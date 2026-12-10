# KobeHouse Launch To-Do List (`kobehousestudio.com` via Vercel)

## 1. Content & Link Finalization
- [ ] **About Tab Links**: Replace the placeholder URLs in `index.html` for **Fos4** and **FreeKev** (`Website`, `Instagram`, `Spotify`, `Untitled`) and remove `aria-disabled="true"` (add `target="_blank" rel="noopener"`).
- [ ] **Public Beat Catalog**: Currently, uploaded beats and covers are stored locally in the visitor's browser (`IndexedDB`). For public visitors to see and stream your beats, host your MP3s and PNG/GIF/video covers (e.g., in a `beats/` folder or Vercel Blob / Cloudflare R2) and load them from a `beats/manifest.json` on startup.
- [ ] **Payments / Checkout**: Connect real payment links (e.g., Stripe Payment Links or Stripe Checkout via a Vercel Serverless Function) to the **Mixing & Mastering Checkout** button (`$20` Single, `$75` EP, `$135` Album) and individual beat cards.
- [ ] **Contact Form Delivery**: Replace or supplement the `mailto:sound@kobehousestudio.com` form handler with a serverless endpoint (e.g., `/api/contact` on Vercel using Resend or Formspree) so visitors without a configured mail app can still send notes directly.

## 2. Git & Vercel Deployment
- [ ] **Commit the Repo**:
  ```bash
  git add index.html styles.css app.js assets/ LAUNCH_TODO.md
  git commit -m "Build KobeHouse homepage"
  ```
- [ ] **Push to GitHub** (or deploy via CLI with `npx vercel --prod`).
- [ ] **Create Vercel Project**:
  - Import the repository in [vercel.com](https://vercel.com).
  - **Framework Preset**: `Other`
  - **Build Command**: *(leave empty)*
  - **Output Directory**: `.` (root)
  - Deploy and verify the generated `*.vercel.app` preview URL.

## 3. Custom Domain (`kobehousestudio.com`)
- [ ] **Add Domain in Vercel**: Go to **Project → Settings → Domains** and add `kobehousestudio.com` and `www.kobehousestudio.com`.
- [ ] **Update DNS at Your Registrar**:
  - Add an `A` record for `@` pointing to `76.76.21.21` (or the IP shown in Vercel).
  - Add a `CNAME` record for `www` pointing to `cname.vercel-dns.com`.
  - Keep your existing **MX / TXT** records intact so `sound@kobehousestudio.com` continues receiving email.
- [ ] **Verify SSL**: Confirm Vercel provisions the HTTPS certificate automatically and `https://kobehousestudio.com` resolves cleanly.

## 4. Pre-Launch QA (Desktop & iOS)
- [ ] **iOS Safari Check**: Test on an iPhone — verify cover videos autoplay inline (`playsinline`), MP3 player audio & seek bar work, `16px` inputs do not trigger zoom, and the Beat Storefront grid scales cleanly (`4 → 3 → 2 → 1` columns).
- [ ] **Audio & Waveform Check**: Confirm the collapsible oscilloscope on the Beats page reacts smoothly when playing a beat.
- [ ] **Mixing & Mastering Check**: Verify all pricing tiers (`$20` Single, `$75` EP, `$135` Album, `+$10` each additional) spin the turntable and route to Checkout.
- [ ] **Contact Check**: Test sending a note to `sound@kobehousestudio.com` and verify `Copy Email` works.
