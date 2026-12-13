import { BillingProvider, CheckoutSessionParams, CheckoutSessionResult, WebhookResult } from '../types';
import crypto from 'crypto';

// Dodo webhooks follow the Standard Webhooks spec:
// https://docs.dodopayments.com/developer-resources/webhooks
const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

// Subscription events that should change the user's plan.
const PRO_EVENTS = new Set(['subscription.active', 'subscription.renewed']);
const FREE_EVENTS = new Set([
  'subscription.cancelled',
  'subscription.expired',
  'subscription.on_hold',
  'subscription.failed',
]);

function getBaseUrl(): string {
  // https://docs.dodopayments.com/developer-resources/checkout-session
  return process.env.BILLING_MODE === 'test'
    ? 'https://test.dodopayments.com'
    : 'https://live.dodopayments.com';
}

/** Decodes a Standard Webhooks secret (`whsec_<base64>`) into the HMAC key. */
function decodeWebhookSecret(secret: string): Buffer {
  const raw = secret.startsWith('whsec_') ? secret.slice('whsec_'.length) : secret;
  return Buffer.from(raw, 'base64');
}

/**
 * Verifies a Standard Webhooks signature. Throws if anything is missing,
 * stale or does not match.
 */
export function verifyStandardWebhook(rawBody: string, headers: Headers, secret: string): void {
  const id = headers.get('webhook-id');
  const timestamp = headers.get('webhook-timestamp');
  const signatureHeader = headers.get('webhook-signature');

  if (!secret) {
    throw new Error('DODO_PAYMENTS_WEBHOOK_SECRET is not set');
  }
  if (!id || !timestamp || !signatureHeader) {
    throw new Error('Missing webhook-id, webhook-timestamp or webhook-signature header');
  }

  // Reject old or future-dated events to block replays.
  const timestampSeconds = Number(timestamp);
  if (!Number.isInteger(timestampSeconds)) {
    throw new Error('Invalid webhook-timestamp');
  }
  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - timestampSeconds);
  if (ageSeconds > WEBHOOK_TOLERANCE_SECONDS) {
    throw new Error('Webhook timestamp is outside the allowed tolerance');
  }

  const expected = crypto
    .createHmac('sha256', decodeWebhookSecret(secret))
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest();

  // Header holds one or more space-separated "v1,<base64>" entries; any match is valid.
  const matches = signatureHeader.split(' ').some((entry) => {
    const [version, signature] = entry.split(',', 2);
    if (version !== 'v1' || !signature) return false;
    const received = Buffer.from(signature, 'base64');
    return received.length === expected.length && crypto.timingSafeEqual(received, expected);
  });

  if (!matches) {
    throw new Error('Invalid Dodo webhook signature');
  }
}

export class DodoBillingProvider implements BillingProvider {
  async createCheckoutSession(params: CheckoutSessionParams): Promise<CheckoutSessionResult> {
    const apiKey = process.env.DODO_PAYMENTS_API_KEY;
    const productId = process.env.DODO_PAYMENTS_PRODUCT_ID;
    if (!apiKey || !productId) {
      throw new Error('Dodo Payments is not configured (DODO_PAYMENTS_API_KEY / DODO_PAYMENTS_PRODUCT_ID)');
    }

    const response = await fetch(`${getBaseUrl()}/checkouts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        product_cart: [{ product_id: productId, quantity: 1 }],
        ...(params.email ? { customer: { email: params.email } } : {}),
        metadata: { userId: params.userId },
        return_url: params.successUrl,
        cancel_url: params.cancelUrl,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Dodo Payments error: ${response.status} - ${errorText}`);
    }

    const data = await response.json();
    if (!data.checkout_url) {
      throw new Error('Dodo Payments did not return a checkout_url');
    }
    return {
      url: data.checkout_url,
      sessionId: data.session_id || '',
    };
  }

  async verifyAndProcessWebhook(rawBody: string, headers: Headers): Promise<WebhookResult> {
    // Signature bypass for local test scripts: development only.
    const bypassSig = headers.get('x-bypass-signature') === 'true';
    if (bypassSig && process.env.NODE_ENV === 'development') {
      console.log('⚠️ Bypassing Dodo signature verification in development mode for mock testing');
    } else {
      verifyStandardWebhook(rawBody, headers, process.env.DODO_PAYMENTS_WEBHOOK_SECRET || '');
    }

    const payload = JSON.parse(rawBody);
    const eventType: string = payload.type;
    const userId: string | undefined = payload.data?.metadata?.userId;
    const ids = {
      customerId: payload.data?.customer?.customer_id as string | undefined,
      subscriptionId: payload.data?.subscription_id as string | undefined,
    };

    if (PRO_EVENTS.has(eventType)) {
      return { userId, plan: 'pro', eventType: 'checkout_success', ...ids };
    }

    if (FREE_EVENTS.has(eventType)) {
      return { userId, plan: 'free', eventType: 'subscription_deleted', ...ids };
    }

    // Includes payment.succeeded: a payment on its own does not grant Pro;
    // the subscription.active / renewed events do.
    return { eventType: 'unhandled' };
  }
}
