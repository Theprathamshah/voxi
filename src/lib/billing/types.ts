export interface CheckoutSessionParams {
  userId: string;
  email: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSessionResult {
  url: string;
  sessionId: string;
}

export interface WebhookResult {
  userId?: string;
  plan?: 'free' | 'pro';
  eventType: 'checkout_success' | 'subscription_deleted' | 'unhandled';
}

export interface BillingProvider {
  createCheckoutSession(params: CheckoutSessionParams): Promise<CheckoutSessionResult>;
  verifyAndProcessWebhook(rawBody: string, headers: Headers): Promise<WebhookResult>;
}
