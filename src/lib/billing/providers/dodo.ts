import { BillingProvider, CheckoutSessionParams, CheckoutSessionResult, WebhookResult } from '../types';
import crypto from 'crypto';

export class DodoBillingProvider implements BillingProvider {
  async createCheckoutSession(params: CheckoutSessionParams): Promise<CheckoutSessionResult> {
    const dodoApiKey = process.env.DODO_PAYMENTS_API_KEY || 'mock_dodo_api_key';
    const productId = process.env.DODO_PAYMENTS_PRODUCT_ID || 'mock_dodo_product_id';

    // Dodo has a test prefix for test keys and test modes
    const isTestMode = process.env.BILLING_MODE === 'test' || dodoApiKey.startsWith('test_');
    const baseUrl = isTestMode ? 'https://test.dodopayments.com' : 'https://api.dodopayments.com';

    const response = await fetch(`${baseUrl}/v1/checkout-sessions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${dodoApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        product_cart: [
          {
            product_id: productId,
            quantity: 1,
          },
        ],
        customer: {
          email: params.email,
        },
        metadata: {
          userId: params.userId,
        },
        success_url: params.successUrl,
        cancel_url: params.cancelUrl,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Dodo Payments error: ${response.status} - ${errorText}`);
    }

    const data = await response.json();
    return {
      url: data.checkout_url || '',
      sessionId: data.checkout_session_id || '',
    };
  }

  async verifyAndProcessWebhook(rawBody: string, headers: Headers): Promise<WebhookResult> {
    const signature = headers.get('x-dodo-signature') || headers.get('webhook-signature') || '';
    const secret = process.env.DODO_PAYMENTS_WEBHOOK_SECRET || '';

    // Support mock signature bypass in development for test webhook scripts
    const bypassSig = headers.get('x-bypass-signature') === 'true';
    if (bypassSig && process.env.NODE_ENV === 'development') {
      console.log('⚠️ Bypassing Dodo signature verification in development mode for mock testing');
    } else {
      if (!signature || !secret) {
        throw new Error('Missing x-dodo-signature or DODO_PAYMENTS_WEBHOOK_SECRET');
      }

      const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(rawBody)
        .digest('hex');

      if (signature !== expectedSignature) {
        throw new Error('Invalid Dodo webhook signature');
      }
    }

    const payload = JSON.parse(rawBody);
    const eventType = payload.type;
    const data = payload.data;
    const metadata = data?.metadata || {};
    const userId = metadata.userId;

    if (eventType === 'subscription.active' || eventType === 'payment.succeeded') {
      return {
        userId,
        plan: 'pro',
        eventType: 'checkout_success',
      };
    }

    if (
      eventType === 'subscription.cancelled' ||
      eventType === 'subscription.expired' ||
      eventType === 'subscription.on_hold'
    ) {
      return {
        userId,
        plan: 'free',
        eventType: 'subscription_deleted',
      };
    }

    return {
      eventType: 'unhandled',
    };
  }
}
