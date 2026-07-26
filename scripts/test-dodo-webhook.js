/**
 * Dodo Payments Webhook Local Simulator
 * Simulates a subscription.active event to upgrade a user.
 * 
 * Usage:
 *   node scripts/test-dodo-webhook.js <USER_ID> [PORT]
 */

const http = require('http');

const userId = process.argv[2];
const port = process.argv[3] || '3000';

if (!userId) {
  console.error('\x1b[31mError: User ID is required.\x1b[0m');
  console.log('Usage: node scripts/test-dodo-webhook.js <USER_ID> [PORT]');
  console.log('Example: node scripts/test-dodo-webhook.js mock_user_xyz');
  process.exit(1);
}

const mockPayload = {
  id: 'evt_dodo_' + Math.random().toString(36).substring(2, 10),
  type: 'subscription.active',
  created_at: new Date().toISOString(),
  data: {
    subscription_id: 'sub_dodo_' + Math.random().toString(36).substring(2, 10),
    customer_id: 'cus_dodo_' + Math.random().toString(36).substring(2, 10),
    status: 'active',
    metadata: {
      userId: userId
    }
  }
};

const payloadString = JSON.stringify(mockPayload);

const options = {
  hostname: 'localhost',
  port: parseInt(port),
  path: '/api/billing/webhook',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payloadString),
    'x-dodo-signature': 'mock_dodo_signature', 
    'x-bypass-signature': 'true' // tells development webhook receiver to bypass Dodo signature verification
  }
};

console.log(`Sending mock Dodo subscription.active webhook to http://localhost:${port}/api/billing/webhook ...`);
console.log(`Target User ID: \x1b[36m${userId}\x1b[0m`);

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
        console.log('\n\x1b[32m✅ Success! The Dodo Payments webhook was processed successfully. Check your database to verify the user has been upgraded to "pro".\x1b[0m');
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
