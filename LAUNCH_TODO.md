# KobeHouse Launch To-Do List (`kobehousestudio.com` via Vercel)

## 1. Content & Link Finalization
- [ ] **About Tab Links**: Replace the placeholder URLs in `index.html` for **Fos4** and **FreeKev** (`Website`, `Instagram`, `Spotify`, `Untitled`) and remove `aria-disabled="true"` (add `target="_blank" rel="noopener"`).
- [x] Connected **kobehouse-beats** to the Vercel project for Production and Development as `BLOB_READ_WRITE_TOKEN`. Use separate storage for previews. Upload only files intended for public streaming and downloading. Browser-only IndexedDB uploads remain on their original device. On the original browser and address, connect the development server to Blob and choose **Publish browser beats** to review and confirm the batch. Existing catalog filenames are skipped. Original local copies remain intact.
- [ ] **Payments / Checkout**: Connect real payment links (e.g., Stripe Payment Links or Stripe Checkout via a Vercel Serverless Function) to the **Mixing & Mastering Checkout** button (`$20` Single, `$75` EP, `$135` Album) and individual beat cards.
- [ ] **Contact Form Delivery**: Replace or supplement the `mailto:sound@kobehousestudio.com` form handler with a serverless endpoint (e.g., `/api/contact` on Vercel using Resend or Formspree) so visitors without a configured mail app can still send notes directly.

## 2. Git & Vercel Deployment
- [x] Configured `UPLOAD_PASSWORD` as a production secret.
- [ ] Use separate preview credentials and storage if needed, then redeploy. Keep it out of public files. Configure rate limiting for POST requests to `/api/upload-session`.
- [ ] Run `npm ci` then `npm start` at http://localhost:8080. Run `vercel env pull .env.local` to refresh the development Blob token. The dev server reads `UPLOAD_PASSWORD` from `~/.config/kobehouse/local.env` if unset. This checkout shares the public catalog with production. Without Blob credentials, the development server shares files on disk in `.data/` only. Deployed functions require Blob. Never serve this project with a static directory server.
- [ ] Check uploads, prices, cover replacement, playback and removal in two browsers. A password unlocks this tab until departure or 24 hours. Direct upload URLs last 15 minutes. Batches accept up to 100 tracks, each file up to 250 MiB. Interrupted batches can leave unlisted media in Blob. Check storage for orphaned files before launch.
- [ ] **Commit the Repo**:
  ```bash
  git add .gitignore api/ lib/ test/ package*.json dev.cjs index.html styles.css app.js assets/ LAUNCH_TODO.md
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
