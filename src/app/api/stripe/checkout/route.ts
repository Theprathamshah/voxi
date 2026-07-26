import { NextResponse } from 'next/server';
import Stripe from 'stripe';

// Helper to get Stripe instance lazily and prevent build-time failures if keys are missing
function getStripe() {
  const apiKey = process.env.STRIPE_SECRET_KEY || 'mock_stripe_secret_key';
  return new Stripe(apiKey, {
    apiVersion: '2025-01-27' as any,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { userId, email } = body;

    if (!userId) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
    }

    const stripe = getStripe();

    // Create a Stripe checkout session
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: 'ClearMic Pro Plan',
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
      client_reference_id: userId,
      customer_email: email || undefined,
      success_url: `${request.headers.get('origin') || 'http://localhost:3000'}/?checkout=success`,
      cancel_url: `${request.headers.get('origin') || 'http://localhost:3000'}/?checkout=cancelled`,
    });

    return NextResponse.json({ url: session.url, sessionId: session.id });
  } catch (error: any) {
    console.error('Stripe checkout error:', error);
    return NextResponse.json({ error: error?.message || 'Internal server error' }, { status: 500 });
  }
}
