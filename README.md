# Voxi

Extract the audio from a video, remove background noise, and download a clean
MP3, WAV or MP4. Everything runs in the browser with WebAssembly, so files never
leave the user's device and processing costs nothing on the server.

- **Free plan:** clips up to 60 s, files up to 100 MB, MP3 128k, 3 downloads a day.
- **Pro plan ($9/month):** clips up to 10 minutes, files up to 250 MB, 192k/320k MP3, WAV and MP4 export, unlimited downloads.

See [hld-lld.md](./hld-lld.md) for the architecture.

## Stack

| Part | Tech |
|---|---|
| App | Next.js 16 (App Router), React 19, Tailwind CSS 4 |
| Media | ffmpeg.wasm (self-hosted); noise removal with RNNoise (Standard) or DeepFilterNet3 (HD), both WASM in a Web Worker |
| Auth and database | Supabase |
| Payments | Stripe or Dodo Payments (`BILLING_PROVIDER`) |
| Analytics | PostHog (optional) |

## Run locally

```bash
npm install
cp .env.example .env.local   # optional; see below
npm run dev                  # http://localhost:3000
```

**Without Supabase settings** the app runs in mock mode: sign-in accepts any
email and password, and data is stored in `.dev-data/` (git-ignored). Mock
mode only works in `npm run dev`; a production build with no Supabase settings
disables sign-in.

To test Pro locally, sign in, copy your mock user id from the browser console,
then run:

```bash
node scripts/test-webhook.js <user-id> 3000         # Stripe-style event
node scripts/test-dodo-webhook.js <user-id> 3000    # Dodo event (signed if DODO_PAYMENTS_WEBHOOK_SECRET is set)
```

## Set up production

1. **Supabase:** create a project and run [supabase_schema.sql](./supabase_schema.sql)
   in the SQL editor. The file is safe to re-run after every update.
2. **Payments:** create a $9/month product. Point the provider's webhook at
   `https://<your-domain>/api/billing/webhook`.
   - Stripe events: `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`.
   - Dodo events: `subscription.active`, `subscription.renewed`, `subscription.cancelled`, `subscription.expired`, `subscription.on_hold`, `subscription.failed`.
3. **Environment variables:** set everything in [.env.example](./.env.example) on your host.
4. **Deploy to Cloudflare Workers** (free, commercial use allowed): follow
   [DEPLOY-CLOUDFLARE.md](./DEPLOY-CLOUDFLARE.md). The build serves the slim
   2.4 MB ffmpeg core from [wasm/ffmpeg-slim](./wasm/ffmpeg-slim/README.md).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `npm run build` | Copy ffmpeg.wasm and download the pinned, checksum-verified DeepFilterNet3 files into `public/vendor`, then start/build Next.js |
| `npm run preview` | Build for Cloudflare and run it locally on the Workers runtime (port 8787) |
| `npm run deploy` | Build and deploy to Cloudflare Workers |
| `npm run lint` | ESLint |
| `node scripts/make-og-image.js` | Rebuild `public/og-image.png` (1200×630) from the logo |
| `node scripts/crop-and-convert.js` | Crop and convert the logo/favicon to WebP |

## Limits are a soft paywall

Media is processed on the user's device, so the duration, size and format
limits are checked in the browser and can be bypassed by a determined user.
The daily download count is enforced on the server. This trade-off is
intentional: it is what keeps the service free to run.
