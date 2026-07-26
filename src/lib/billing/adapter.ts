import { BillingProvider } from './types';
import { StripeBillingProvider } from './providers/stripe';
import { DodoBillingProvider } from './providers/dodo';

export function getBillingProvider(): BillingProvider {
  const provider = process.env.BILLING_PROVIDER || 'stripe';
  
  if (provider === 'dodo') {
    return new DodoBillingProvider();
  }
  
  return new StripeBillingProvider();
}
