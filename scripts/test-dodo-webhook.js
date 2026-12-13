/**
 * Dodo Payments Webhook Local Simulator
 * Simulates a subscription.active event to upgrade a user.
 * 
 * Usage:
 *   node scripts/test-dodo-webhook.js <USER_ID> [PORT]
 *
 * If DODO_PAYMENTS_WEBHOOK_SECRET is set, the event is signed exactly like
 * Dodo does (Standard Webhooks), so it also tests signature verification.
 * Otherwise it sends the dev-only bypass header.
 */

const http = require('http');
const crypto = require('crypto');

const userId = process.argv[2];
const port = process.argv[3] || '3000';

if (!userId) {
  console.error('\x1b[31mError: User ID is required.\x1b[0m');
  console.log('Usage: node scripts/test-dodo-webhook.js <USER_ID> [PORT]');
  console.log('Example: node scripts/test-dodo-webhook.js mock_user_xyz');
  process.exit(1);
}

const mockPayload = {
  business_id: 'bus_test',
  type: 'subscription.active',
  timestamp: new Date().toISOString(),
  data: {
    payload_type: 'Subscription',
    subscription_id: 'sub_dodo_' + Math.random().toString(36).substring(2, 10),
    customer_id: 'cus_dodo_' + Math.random().toString(36).substring(2, 10),
    status: 'active',
    metadata: {
      userId: userId
    }
  }
};

const payloadString = JSON.stringify(mockPayload);

const secret = process.env.DODO_PAYMENTS_WEBHOOK_SECRET;
const signatureHeaders = {};
if (secret) {
  const webhookId = 'msg_' + crypto.randomBytes(8).toString('hex');
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const key = Buffer.from(secret.startsWith('whsec_') ? secret.slice(6) : secret, 'base64');
  const signature = crypto
    .createHmac('sha256', key)
    .update(`${webhookId}.${timestamp}.${payloadString}`)
    .digest('base64');
  signatureHeaders['webhook-id'] = webhookId;
  signatureHeaders['webhook-timestamp'] = timestamp;
  signatureHeaders['webhook-signature'] = `v1,${signature}`;
  console.log('Signing event with DODO_PAYMENTS_WEBHOOK_SECRET (Standard Webhooks).');
} else {
  signatureHeaders['x-bypass-signature'] = 'true'; // dev-only bypass
  console.log('No DODO_PAYMENTS_WEBHOOK_SECRET set: using the dev-only signature bypass.');
}

const options = {
  hostname: 'localhost',
  port: parseInt(port),
  path: '/api/billing/webhook',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payloadString),
    ...signatureHeaders,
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
