import { NextResponse } from 'next/server';
import { getBillingProvider } from '@/lib/billing/adapter';
import { getAuthenticatedUser, isMockDevMode } from '@/lib/auth/server';

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userId = user.id;

    // Use the verified account email. Mock users have none on the server,
    // so only in local mock dev do we accept the email from the body.
    let email = user.email ?? '';
    if (!email && isMockDevMode()) {
      const body = await request.json().catch(() => ({}));
      email = typeof body.email === 'string' ? body.email : '';
    }

    const provider = getBillingProvider();
    
    const origin = request.headers.get('origin') || 'http://localhost:3000';
    const successUrl = `${origin}/?checkout=success`;
    const cancelUrl = `${origin}/?checkout=cancelled`;

    const session = await provider.createCheckoutSession({
      userId,
      email,
      successUrl,
      cancelUrl,
    });

    return NextResponse.json({ url: session.url, sessionId: session.sessionId });
  } catch (error: any) {
    console.error('Billing checkout error:', error);
    return NextResponse.json({ error: error?.message || 'Failed to initiate checkout session' }, { status: 500 });
  }
}
