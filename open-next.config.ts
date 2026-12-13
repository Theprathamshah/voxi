import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// No incremental cache: the home page is fully static (prerendered at build)
// and the API routes are dynamic, so nothing needs ISR storage.
export default defineCloudflareConfig({});
