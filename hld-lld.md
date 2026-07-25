
# ClearMic: Audio Extraction & Noise Reduction SaaS

## Architecture Design Document (HLD & LLD)

---

## 1. High-Level Design (HLD)

### 1.1 Architecture Overview

The system architecture follows a "Client-Heavy / Server-Light" model. The heavy lifting of media processing (video-to-audio extraction and AI noise reduction) happens entirely within the user's browser via WebAssembly (WASM). This eliminates the need for expensive GPU cloud infrastructure, dropping server processing costs to zero.

### 1.2 System Components

1. **Client Application (Next.js on Vercel):** Serves the static assets, handles routing, and renders the React application.
2. **Processing Engine (WebAssembly):**
   - `@ffmpeg/ffmpeg`: Handles container parsing, extracting the audio stream (MP3/WAV) from the input video (MP4/MOV).
   - `@timephy/rnnoise-wasm`: Processes the raw audio buffer locally to suppress background noise using an RNN (Recurrent Neural Network).
3. **Authentication & Database (Supabase):** Manages user sessions, OAuth, and tracks free-tier usage limits.
4. **Payment Gateway (Stripe):** Handles checkout sessions, subscriptions, and webhooks for account upgrades.

### 1.3 Data Flow

1. User uploads an MP4 file into the browser UI.
2. Client checks authentication state and verifies the file size against the user's current tier.
3. The WebAssembly engine loads `ffmpeg.wasm` and extracts the audio track into browser memory.
4. The WebAssembly engine loads `rnnoise-wasm` and applies the noise suppression model to the audio buffer.
5. The Client application generates an MP3 `Blob` URL.
6. If the user is on the Free tier and the file exceeds the free limit, a Stripe paywall blocks the download. Otherwise, the user downloads the final MP3 directly to their hard drive.

---

## 2. Low-Level Design (LLD)

### 2.1 Database Schema (Supabase / PostgreSQL)

**Table: `users`** (Auto-managed by Supabase Auth)

- `id` (UUID, Primary Key)
- `email` (String, Unique)
- `created_at` (Timestamp)

**Table: `subscriptions`**

- `user_id` (UUID, Foreign Key -> users.id)
- `stripe_customer_id` (String)
- `stripe_subscription_id` (String, nullable)
- `plan_type` (Enum: `free`, `pro`)
- `credits_used` (Integer, default 0)

### 2.2 Directory Structure (Next.js 16 App Router)

```text
/app
  /api
    /stripe-webhook      // Webhook listener for Stripe events (updates Supabase)
  /dashboard             // Main workspace for authenticated users (protected route)
  layout.tsx             // Global layout (includes required COOP/COEP headers)
  page.tsx               // Landing page (marketing, pricing, login)
/components
  /AudioPlayer           // UI component for previewing before/after audio
  /Dropzone              // UI component for handling file drag-and-drop
  /PaywallModal          // UI component for prompting Stripe checkout
/lib
  /audio                 // WebAssembly wrappers (ffmpeg integration, rnnoise execution)
  /supabase              // Database client configuration and queries
```
