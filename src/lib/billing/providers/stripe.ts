import { BillingProvider, CheckoutSessionParams, CheckoutSessionResult, WebhookResult } from '../types';
import Stripe from 'stripe';

let stripeInstance: Stripe | null = null;
function getStripeInstance() {
  if (!stripeInstance) {
    const key = process.env.STRIPE_SECRET_KEY || 'mock_stripe_secret_key';
    stripeInstance = new Stripe(key, {
      apiVersion: '2025-01-27' as any,
      // fetch-based client: works on Node and on Cloudflare Workers.
      httpClient: Stripe.createFetchHttpClient(),
    });
  }
  return stripeInstance;
}

export class StripeBillingProvider implements BillingProvider {
  async createCheckoutSession(params: CheckoutSessionParams): Promise<CheckoutSessionResult> {
    const stripe = getStripeInstance();
    
    // Create a Stripe checkout session with inline price details
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: 'Voxi Pro Plan',
              description: 'Unlimited offline local voice isolation & audio extraction (MP3 / WAV)',
            },
            unit_amount: 900, // $9.00
            recurring: {
              interval: 'month',
            },
          },
          quantity: 1,
        },
      ],
      mode: 'subscription',
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
      client_reference_id: params.userId,
      customer_email: params.email || undefined,
      subscription_data: {
        metadata: {
          userId: params.userId,
        },
      },
    });

    return {
      url: session.url || '',
      sessionId: session.id,
    };
  }

  async verifyAndProcessWebhook(rawBody: string, headers: Headers): Promise<WebhookResult> {
    const stripe = getStripeInstance();
    const sig = headers.get('stripe-signature') || '';
    const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET || '';

    let event: Stripe.Event;

    // Support mock signature bypass in development for test webhook scripts
    const bypassSig = headers.get('x-bypass-signature') === 'true';
    if (bypassSig && process.env.NODE_ENV === 'development') {
      console.log('⚠️ Bypassing Stripe signature verification in development mode for mock testing');
      event = JSON.parse(rawBody) as Stripe.Event;
    } else {
      if (!sig || !endpointSecret) {
        throw new Error('Missing stripe-signature or STRIPE_WEBHOOK_SECRET');
      }
      // Async variant uses Web Crypto, which is what Cloudflare Workers provide
      // (the sync one needs Node's crypto and throws there).
      event = await stripe.webhooks.constructEventAsync(rawBody, sig, endpointSecret);
    }

    const session = event.data.object as any;

    if (event.type === 'checkout.session.completed') {
      const userId = session.client_reference_id;
      return {
        userId,
        plan: 'pro',
        eventType: 'checkout_success',
        customerId: typeof session.customer === 'string' ? session.customer : session.customer?.id,
        subscriptionId: typeof session.subscription === 'string' ? session.subscription : session.subscription?.id,
      };
    }

    if (
      event.type === 'customer.subscription.deleted' ||
      event.type === 'customer.subscription.updated'
    ) {
      const userId = session.metadata?.userId;
      const status = session.status;
      if (status !== 'active' && status !== 'trialing') {
        return {
          userId,
          plan: 'free',
          eventType: 'subscription_deleted',
          customerId: typeof session.customer === 'string' ? session.customer : session.customer?.id,
          subscriptionId: session.id,
        };
      }
    }

    return {
      eventType: 'unhandled',
    };
  }
}
