# Deploying Voxi to Cloudflare Workers

Voxi runs on Cloudflare Workers through the official Next.js adapter
([`@opennextjs/cloudflare`](https://opennext.js.org/cloudflare)). Static files
(the page, ffmpeg.wasm, the DeepFilterNet model) are served by Cloudflare's
asset CDN; only the 5 API routes run as Worker code.

**Cost:** $0 on the Workers Free plan (100,000 API requests/day; static file
requests and bandwidth are free and unmetered). Commercial use is allowed.

What the repo already contains (nothing to change by hand):

| File | Purpose |
|---|---|
| `wrangler.jsonc` | Worker name `voxi`, Node.js compatibility, static assets |
| `open-next.config.ts` | Adapter config (no cache storage needed) |
| `public/_headers` | Long-term caching for content-hashed `/_next/static/*` |
| `package.json` scripts | `preview`, `deploy`, `upload`, `cf-typegen` |
| `wasm/ffmpeg-slim/dist/` | 2.4 MB ffmpeg core (the 32 MB one is over Cloudflare's 25 MiB file limit). **Must be committed.** |

---

## Step 1: Commit and push

Commit everything, including `wasm/ffmpeg-slim/dist/`, and push to GitHub.
A Cloudflare build without that folder stops with a clear error on purpose.

## Step 2: Create the Worker from your GitHub repo

1. Sign up / log in at <https://dash.cloudflare.com> (free plan is fine).
2. **Workers & Pages** -> **Create** -> **Import a repository** -> connect GitHub
   and pick the `voxi` repository.
3. Build settings:

   | Setting | Value |
   |---|---|
   | Project name | `voxi` (must match `name` in `wrangler.jsonc`) |
   | Production branch | `main` |
   | Build command | `npx opennextjs-cloudflare build` |
   | Deploy command | `npx opennextjs-cloudflare deploy` |
   | Non-production branch deploy command | `npx opennextjs-cloudflare upload` (gives preview URLs for PR branches) |
   | Root directory | `/` |

4. Under **Build variables** (Advanced settings), add the **public** values.
   These are baked into the page when it is built, so they must exist at build
   time:

   | Build variable | Value |
   |---|---|
   | `NEXT_PUBLIC_SITE_URL` | `https://yourdomain.com` (or the workers.dev URL until you add a domain) |
   | `NEXT_PUBLIC_SUPABASE_URL` | from Supabase -> Project Settings -> API |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | same page (the `anon` / publishable key) |
   | `NEXT_PUBLIC_POSTHOG_KEY` | optional |
   | `NEXT_PUBLIC_POSTHOG_HOST` | optional, e.g. `https://us.i.posthog.com` |
   | `NODE_VERSION` | `22` |

5. **Save and Deploy.** The first build takes a few minutes. You get a URL like
   `https://voxi.<your-subdomain>.workers.dev`.

## Step 3: Add the runtime secrets

Worker -> **Settings** -> **Variables and Secrets** -> **Add**. Use type
**Secret** for keys, **Text** for plain settings. These are read by the API
routes at request time (`keep_vars` in `wrangler.jsonc` keeps them across
deploys).

| Name | Type | Value |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | Supabase -> Project Settings -> API (`service_role`). Never expose this. |
| `FEEDBACK_IP_SALT` | Secret | any long random string (`openssl rand -hex 32`) |
| `BILLING_PROVIDER` | Text | `dodo` or `stripe` |
| `BILLING_MODE` | Text | `test` while testing, `live` at launch |
| `DODO_PAYMENTS_API_KEY` | Secret | if using Dodo |
| `DODO_PAYMENTS_PRODUCT_ID` | Text | if using Dodo |
| `DODO_PAYMENTS_WEBHOOK_SECRET` | Secret | if using Dodo (from step 5) |
| `STRIPE_SECRET_KEY` | Secret | if using Stripe |
| `STRIPE_WEBHOOK_SECRET` | Secret | if using Stripe (from step 5) |

Secrets apply immediately; no rebuild needed. (Changing a `NEXT_PUBLIC_*`
build variable does need a rebuild: **Deployments** -> **Retry deployment**.)

## Step 4: Custom domain

1. If your domain is not on Cloudflare yet: dashboard -> **Add a domain** ->
   follow the steps to change the nameservers at your registrar (takes minutes
   to a few hours).
2. Worker -> **Settings** -> **Domains & Routes** -> **Add** -> **Custom domain**
   -> `yourdomain.com` (and `www.yourdomain.com` if you want it).
3. Set `NEXT_PUBLIC_SITE_URL` to `https://yourdomain.com` and redeploy.

## Step 5: Point Supabase and payments at the new URL

- **Supabase** -> Authentication -> URL Configuration:
  - Site URL: `https://yourdomain.com`
  - Redirect URLs: add `https://yourdomain.com/**` (and the workers.dev URL
    while testing).
- **Supabase** -> SQL editor: run `supabase_schema.sql` once if you have not
  since the security fixes (it is safe to re-run).
- **Dodo** (dashboard -> Developer -> Webhooks) or **Stripe** (Developers ->
  Webhooks): add endpoint `https://yourdomain.com/api/billing/webhook` with the
  subscription events listed in README.md. Copy its signing secret into the
  matching Worker secret (step 3).

## Step 6: Check it

- Open the site, upload a short MP4, export MP3 with Standard and with HD.
- Sign up, check the plan shows **Free**, do a test checkout in test mode and
  confirm the plan switches to **Pro** (that proves the webhook + secrets).
- Worker -> **Logs** shows API errors live (observability is on).

## Step 7: Retire Vercel

Once the custom domain serves from Cloudflare and checkout works, delete the
Vercel project (or remove its domain) so webhooks and users only hit one host.

---

## Optional: deploy from your laptop instead of GitHub

```bash
npx wrangler login            # once, opens the browser
npm run deploy                # builds and deploys
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY   # one per secret
```

`NEXT_PUBLIC_*` values must be in `.env.local` (or your shell) when you run
`npm run deploy`.

## Test the Cloudflare runtime locally

```bash
cp .dev.vars.example .dev.vars   # fill in what you need
npm run preview                  # http://localhost:8787, real Workers runtime
```

## Limits worth knowing (Free plan)

| Limit | Voxi today |
|---|---|
| Worker size 3 MiB compressed | 1.1 MiB |
| Static file 25 MiB each | largest 8.6 MB (DeepFilterNet) |
| 100,000 Worker requests/day | only API calls count; static files do not |
| 10 ms CPU per request | API routes are light; the heavy work runs in the browser |

If you ever outgrow these, Workers Paid is $5/month.
