# Voxi: Architecture (HLD & LLD)

## 1. High-level design

### 1.1 Overview

Voxi is **client-heavy, server-light**. All media processing (audio extraction,
noise removal, encoding) runs in the user's browser with WebAssembly. The server
only handles accounts, plan limits, payments and feedback, so the cost of
running Voxi does not grow with the amount of media processed.

### 1.2 Components

| Component | Role |
|---|---|
| **Next.js app** (Cloudflare Workers via `@opennextjs/cloudflare`) | Static UI and assets from Cloudflare's CDN; 5 API routes run as Worker code |
| **ffmpeg.wasm** (single-thread core) | Reads the video, extracts/resamples audio, encodes MP3/WAV, muxes MP4. Self-hosted from `/vendor/ffmpeg`. Uses Voxi's slim LGPL build from `wasm/ffmpeg-slim` when present, else the full upstream core |
| **RNNoise** (WASM) | "Standard" noise removal: small and fast, 48 kHz, run in a Web Worker |
| **DeepFilterNet3** (WASM) | "HD" noise removal: stronger on broadband noise (fans, hiss, music, crowds). 17 MB, fetched from `/vendor/deepfilternet` on first use, then browser-cached. Loaded through our own sandboxed glue (no network/DOM access for the module) |
| **Supabase** | Auth (email/password), `subscriptions` and `feedback` tables, realtime plan updates |
| **Stripe or Dodo Payments** | Checkout and subscription webhooks, behind one `BillingProvider` interface |
| **PostHog** | Optional product analytics |

No COOP/COEP headers are needed: the single-thread ffmpeg core and both noise
models do not use `SharedArrayBuffer`.

### 1.3 Processing flow

1. The user picks an MP4 and a trim range. The browser checks plan limits (soft paywall).
2. ffmpeg mounts the file with **WORKERFS**, so the video is read lazily from disk and never copied into memory.
3. ffmpeg extracts the trimmed audio as **mono 48 kHz 32-bit float PCM**.
4. If noise removal is on, the samples are transferred (not copied) to a **Web Worker** that runs the chosen model (RNNoise or DeepFilterNet3) in place and transfers them back. The page stays responsive. Each model's algorithmic delay (RNNoise 960 samples, DeepFilterNet3 1440) is removed, so audio stays in sync with the video.
5. ffmpeg encodes the clean PCM to MP3 or WAV, or muxes it with the original video stream (stream copy) into an MP4.
6. The result is shown as a Blob URL. Downloading a file consumes one daily export for free users (checked on the server).

### 1.4 Payment flow

1. `POST /api/billing/checkout` (authenticated) creates a checkout session with the user id in its metadata.
2. The provider calls `POST /api/billing/webhook`. The signature is verified (Stripe SDK, or Standard Webhooks for Dodo).
3. The webhook upserts `subscriptions.plan_type` and the provider customer/subscription ids. On any database error it returns 500 so the provider retries.
4. Supabase Realtime pushes the change to the open page, which shows "upgraded to PRO".

## 2. Low-level design

### 2.1 Database (`supabase_schema.sql`)

**`public.subscriptions`** (one row per user, created by a trigger on sign-up)

| Column | Notes |
|---|---|
| `user_id` | PK, references `auth.users` |
| `plan_type` | `free` or `pro` |
| `exports_today`, `last_export_date` | Daily free download counter (UTC day) |
| `stripe_customer_id`, `stripe_subscription_id` | Billing provider ids (Stripe or Dodo) |
| `updated_at` | |

RLS: users can read their own row. All writes use the service role on the server.

**`public.consume_export(user_id, daily_limit)`**: checks and increments the
counter in a single `UPDATE`, so parallel requests cannot exceed the limit.
Callable only by the service role.

**`public.feedback`**: type, message, optional email and user id, `ip_hash`
for rate limiting. No public insert policy; inserts go through the API.

### 2.2 API routes

| Route | Auth | Purpose |
|---|---|---|
| `GET /api/usage` | Bearer token | Current plan and exports left today |
| `POST /api/usage` | Bearer token | Consume one export (atomic). 400 `limit_reached` when used up |
| `POST /api/billing/checkout` | Bearer token | Create a checkout session |
| `POST /api/billing/webhook` | Provider signature | Apply plan changes |
| `POST /api/feedback` | Optional | Validated, 5 per IP per 10 minutes |
| `/api/mock-db` | Mock token | Local development only; 404 everywhere else |

The caller is always identified from the `Authorization: Bearer <access token>`
header (`src/lib/auth/server.ts`), never from a user id in the request.

### 2.3 Directory structure

```text
src/
  app/
    page.tsx                 Page: wires hooks and components together
    layout.tsx               Metadata (OG image, icons), PostHog provider
    api/                     Routes listed above
  components/                Header, Toast, SourceVideo (Dropzone + Trimmer),
                             ExportOptions, ProcessPanel (+ PipelineStatus),
                             ResultCard, AuthModal, PaywallModal, FeedbackWidget
  hooks/
    usePipeline.ts           File, trim range, export settings, processing run
    useSubscription.ts       Plan + exports left, realtime updates
    useAuthUser.ts           Current Supabase user
    useTheme.ts              Light/dark theme
  lib/
    audio/
      audioProcessor.ts      ffmpeg pipeline (WORKERFS, raw PCM, encode/mux)
      denoise.worker.ts      Runs RNNoise or DeepFilterNet3 in a Web Worker
      denoise.ts             Delay-compensated frame loop (unit-testable)
      rnnoise/               Vendored RNNoise WASM + wrapper (48 kHz)
      deepfilter/            Sandboxed loader for the DeepFilterNet3 WASM build
    auth/                    authFetch (client) and getAuthenticatedUser (server)
    billing/                 BillingProvider interface, Stripe and Dodo adapters
    supabase.ts              Supabase clients; mock client for local dev
    devdb.ts                 JSON store for local mock mode only
    plans.ts                 Plan limits shared by UI and API
scripts/
  copy-ffmpeg.js             Copies ffmpeg.wasm (slim core if built) into public/vendor (pre dev/build)
  fetch-deepfilter.js        Downloads pinned DeepFilterNet3 model + WASM, verifies SHA-256
  make-og-image.js           Builds the 1200x630 social preview image
  test-webhook.js            Simulate a Stripe upgrade locally
  test-dodo-webhook.js       Simulate a Dodo upgrade locally
wasm/ffmpeg-slim/            Recipe for the slim LGPL ffmpeg.wasm core (Dockerfile, components, build)
.github/workflows/ffmpeg-slim.yml  Builds that core on GitHub Actions (manual trigger)
supabase_schema.sql          Full, re-runnable database schema
```

### 2.4 Limits (`src/lib/plans.ts`)

| | Free | Pro |
|---|---|---|
| Clip length | 60 s | 10 min |
| File size | 100 MB | 250 MB |
| Formats | MP3 128k | MP3 128k/192k/320k, WAV, MP4 |
| Downloads | 3 per day (server-enforced) | Unlimited |

Length, size and format limits are checked in the browser only, because the
media never reaches the server.
