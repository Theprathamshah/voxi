import { NextResponse } from 'next/server';
import { getBillingProvider } from '@/lib/billing/adapter';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { userId, email } = body;

    if (!userId) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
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
