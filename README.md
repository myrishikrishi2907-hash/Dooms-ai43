# DOOMS AI

**Your AI. Your Imagination. Your World.**

DOOMS AI is a full-stack AI studio built with React, TypeScript, Tailwind CSS, Express, Three.js, MediaPipe, and the `@google/genai` SDK.

## Features

- **AI Chat (`gemini-4-hydrogen`)**: Streaming multi-turn responses over Server-Sent Events (SSE), Markdown & syntax-tagged code rendering, Copy, Regenerate, Stop generation, New Chat, Rename, Delete, Search, and Markdown export.
- **AI Image Generator (`gemini-3.1-flash-lite-image` / `gemini-nano-banana-3`)**: Server-side image generation with aspect ratio and model selection, download, automatic IndexedDB gallery persistence, and direct launch to the 3D Gesture Studio. *(Note: Gemini image generation models require a billing-enabled Gemini API key.)*
- **3D Gesture Studio**: Interactive 2.5D luminance-derived depth-parallax experience rendered with Three.js (`ShaderMaterial` + `RoomEnvironment`) and controlled by MediaPipe hand tracking (move hand to pan/tilt, pinch to zoom, rotate hand to rotate, open palm to pause, closed fist to reset) with full touchscreen & mouse fallback. Camera tracks and WebGL resources are disposed cleanly on exit.
- **Image Gallery**: Local IndexedDB gallery with search, filtering, download, delete, and local image upload support.
- **Security & Privacy**: All Gemini calls execute exclusively on the server via `/api/chat` and `/api/image/generate` using `process.env.GEMINI_API_KEY`. Input validation, payload limits, and per-IP rate limiting protect every endpoint, and zero API keys are exposed in browser bundles.

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables (copy `.env.example` or set in AI Studio **Settings > Secrets**):
   ```bash
   GEMINI_API_KEY="your-gemini-api-key"
   APP_URL="http://localhost:3000"
   ```
3. Start the full-stack development server on port `3000`:
   ```bash
   npm run dev
   ```

## Production Build & Cloud Run Deployment

1. Build the Vite frontend:
   ```bash
   npm run build
   ```
2. Start the production Express server:
   ```bash
   NODE_ENV=production npm start
   ```
3. Deploy via **Google AI Studio → Deploy to Cloud Run** (or `gcloud run deploy`) with `GEMINI_API_KEY` stored as a Cloud Run secret environment variable. Never commit `.env` files to GitHub.

## Free Publishing via GitHub

### Option A: GitHub Pages (100% Free Static Hosting)
GitHub Pages serves static HTML/CSS/JS only (no Node.js server), so **3D Gesture Studio** (`/touchless-gesture/index.html` and the 3D Gesture Studio view), **Image Gallery (uploads)**, and **Settings** work completely free, while `/api/chat` and `/api/image/generate` require a Node backend.
1. Click the **GitHub** icon in Google AI Studio to push this repository to GitHub (on `main`).
2. In your GitHub repository, open **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. The included `.github/workflows/deploy-pages.yml` workflow builds `./dist` automatically and publishes your live site at `https://<your-username>.github.io/<repo-name>/` (and the standalone gesture app at `https://<your-username>.github.io/<repo-name>/touchless-gesture/`).

### Option B: Free Full-Stack Hosting (GitHub + Render Free Tier)
To publish **both** Gemini AI Chat (`server.ts`) and 3D Gesture Studio for free without Cloud Run billing:
1. Push the repository to GitHub from AI Studio.
2. Create a free **Web Service** on Render connected to your GitHub repo:
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Environment Variables:** `NODE_ENV=production` and `GEMINI_API_KEY=<your-free-tier-gemini-key>`

