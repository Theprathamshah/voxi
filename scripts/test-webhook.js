/**
 * Stripe Webhook Local Simulator
 * Simulates a Stripe checkout.session.completed event to upgrade a Supabase user.
 * 
 * Usage:
 *   node scripts/test-webhook.js <SUPABASE_USER_ID> [PORT]
 */

const http = require('http');

const userId = process.argv[2];
const port = process.argv[3] || '3000';

if (!userId) {
  console.error('\x1b[31mError: Supabase User ID is required.\x1b[0m');
  console.log('Usage: node scripts/test-webhook.js <SUPABASE_USER_ID> [PORT]');
  console.log('Example: node scripts/test-webhook.js e58eb66b-4e89-42b7-a3f2-ef49fb59f23b');
  process.exit(1);
}

// Generate the simulated Stripe webhook checkout session payload
const mockPayload = {
  id: 'evt_test_' + Math.random().toString(36).substring(2, 10),
  object: 'event',
  api_version: '2025-01-27',
  created: Math.floor(Date.now() / 1000),
  type: 'checkout.session.completed',
  data: {
    object: {
      id: 'cs_test_' + Math.random().toString(36).substring(2, 15),
      object: 'checkout.session',
      customer: 'cus_test_' + Math.random().toString(36).substring(2, 10),
      subscription: 'sub_test_' + Math.random().toString(36).substring(2, 10),
      client_reference_id: userId,
      customer_email: 'test-user@example.com',
      payment_status: 'paid',
      status: 'complete'
    }
  }
};

const payloadString = JSON.stringify(mockPayload);

const options = {
  hostname: 'localhost',
  port: parseInt(port),
  path: '/api/stripe-webhook',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payloadString),
    'stripe-signature': 't=12345,v1=mock_signature', // dummy signature signature format
    'x-bypass-signature': 'true' // tells development webhook receiver to bypass Stripe signature verification
  }
};

console.log(`Sending mock checkout.session.completed webhook to http://localhost:${port}/api/stripe-webhook ...`);
console.log(`Target Supabase User ID: \x1b[36m${userId}\x1b[0m`);

const req = http.request(options, (res) => {
  let responseData = '';

  res.on('data', (chunk) => {
    responseData += chunk;
  });

  res.on('end', () => {
    console.log(`HTTP Status Code: ${res.statusCode} ${res.statusMessage}`);
    try {
      const parsed = JSON.parse(responseData);
      console.log('Response body:', JSON.stringify(parsed, null, 2));
      if (res.statusCode === 200) {
        console.log('\n\x1b[32m✅ Success! The webhook was processed successfully. Check your Supabase database to verify the user has been upgraded to "pro".\x1b[0m');
      } else {
        console.log('\n\x1b[31m❌ Failed! The webhook endpoint returned an error status.\x1b[0m');
      }
    } catch (e) {
      console.log('Response body (raw):', responseData);
      console.log('\n\x1b[31m❌ Failed! Unable to parse response as JSON.\x1b[0m');
    }
  });
});

req.on('error', (e) => {
  console.error(`\x1b[31mError connecting to server: ${e.message}\x1b[0m`);
  console.log('Make sure your Next.js local server is running (e.g. npm run dev) on port ' + port);
});

req.write(payloadString);
req.end();
