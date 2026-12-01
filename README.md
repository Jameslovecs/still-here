# Still Here

**A little film for a love that stays.** A free, private memorial film studio for pets and people. English interface; no account or API key required.

**Live:** https://still-here-memories.jamesbonds520.chatgpt.site  
**Source:** https://github.com/Jameslovecs/still-here

## What works

- Upload or drop 1–6 JPG, PNG, or WebP photos (up to 15 MB each).
- Add a name, years together, a shared memory, and individual photo captions.
- Reorder/remove photos; select Sunlight, Moonlight, or Timeless styling.
- Portrait (720×900), square (800×800), or landscape (1280×720) framing.
- Preview a 4, 6, or 8 second segment per photo with gentle motion.
- Optional **actual local AI depth estimation** using Depth Anything V2 Small through Transformers.js. A foreground mask creates subtle 2.5D parallax; no cloud inference.
- Download a real video with an optional original synthesized ambient soundtrack. Recent Chrome supports MP4; other browsers may produce WebM.
- Download a PNG frame or a JSON project to edit later.
- Sample photos, keyboard controls, reduced-motion preview, consent before media export, cancellation, and safe handling of malformed projects.

## Run locally

Prerequisites: Python 3. For development checks, Node.js 20+ and npm.

```sh
git clone https://github.com/Jameslovecs/still-here.git
cd still-here
python3 -m http.server 5173 --directory dist
```

Open http://localhost:5173. No build step and no production npm dependencies.

Optional development tooling:

```sh
npm ci
npm run check
# Keep the server running in another terminal.
# Tests use an installed Google Chrome browser via Playwright.
npm test
node tests/ai.mjs
node tests/video.mjs
node tests/mobile.mjs
```

`npm test` writes sample-only test artifacts to ignored `test-results/`. Run `tests/video.mjs` after the smoke test. The AI test needs access to jsDelivr and Hugging Face. Set `TEST_URL` to test another deployment with smoke/AI tests. Tests require a desktop environment with Google Chrome installed; browser screenshot rendering can vary between versions.

## Deploy for free

The complete app is the `dist/` directory. Serve it on any static HTTPS host that supports JavaScript module workers. No server, database, environment variables, paid model API, or secret is needed.

### GitHub Pages (alternative hosting)

1. Create a public repository and push this source.
2. Copy the **contents** of `dist/` to a `gh-pages` branch and add an empty `.nojekyll` file.
3. In repository Settings → Pages, select `gh-pages` and `/ (root)`.
4. Open the HTTPS URL GitHub provides. All asset paths are relative so project subpaths work.

The current production site is published with Sites. `.openai/hosting.json` identifies this deployment and declares `dist` as the static directory; its project identifier is not a secret. A fork should use its own site identifier or another static host. Sites credentials are managed outside the repository, never committed. Updating GitHub alone does not update the Sites deployment; publish the same tested commit through Sites separately.

## Architecture

- `dist/index.html` — English landing page and memory studio.
- `dist/style.css` — responsive layouts and visual design.
- `dist/app.js` — image validation/downsampling, editor, Canvas renderer, Web Audio soundtrack, MediaRecorder export, project import/export.
- `dist/depth-worker.js` — AI model loading and inference off the main thread. Pinned Transformers.js 3.8.1 loads from jsDelivr; the public model loads from Hugging Face. WebAssembly uses one thread to avoid cross-origin isolation requirements.
- `tests/` — browser flow, real AI inference, exported-video decoding, and mobile checks.

## Privacy and data handling

Photos are decoded and resized locally, held in tab memory, and passed locally to the AI worker. The app makes no photo upload, analytics, or tracking requests. The model and runtime download as ordinary GET requests; providers and hosting infrastructure can receive connection metadata such as IP addresses. The production host also injects a Cloudflare browser-security check that can POST security telemetry to its own `/cdn-cgi/challenge-platform/` endpoint; this is separate from the application and does not upload the selected photo. Model weights may be cached by the browser. There is no app-level photo persistence, localStorage, database, or backend.

Closing/refreshing the tab discards unsaved edits. Downloaded project JSON files contain photos and text and should be treated as private. Clearing a project does not delete files already downloaded to your device. Image resizing strips original metadata from exported project photos.

Only base64 JPEG/PNG/WebP image data is accepted from project files. Remote image references and arbitrary markup are rejected. User captions are rendered as text, not HTML. `.env` files and test artifacts are ignored. Do not add credentials to client-side JavaScript.

## Honest scope and limitations

This is a working **photo-based keepsake MVP**, not a full generative video service. It does not invent gestures, recreate voices, simulate conversations, or generate new scenes. AI estimates depth and animates perspective. Its masks can have artifacts; standard motion remains available if AI fails. No claims of grief treatment are made.

- First AI use downloads roughly 30 MB of model weights plus the runtime, and can take minutes. Restricted networks or older/mobile browsers may not support it.
- AI is applied to the selected photo. Regenerate depth after reopening a saved project; depth masks are not in the JSON backup.
- Recording runs in real time. Keep the tab visible; switching tabs cancels rather than delivering a frozen recording.
- Frame cropping is centered. A manual crop/focal-point editor is not implemented.
- Recent desktop Chrome is the tested video-export target. Mobile layout is tested at 390 px; physical iOS/Safari recording is not verified. Browser codecs determine MP4 vs WebM.
- No user accounts, hosted memorial pages, payment checkout, cloud storage, or generative video provider is implemented.
- Photos, names, and stories shown in the demo are illustrative, not testimonials or real memorial claims.

## Validation

Local Chrome checks exercise actual file upload, captions, reorder, consent gating, preview playback, PNG export, project save/reopen, malformed project rejection, bad upload rejection, video recording, cancellation, and narrow-screen overflow. A separate test performs real model inference and asserts that the application makes no non-GET requests and that no image data appears in POST bodies. Host-managed Cloudflare security-check requests are classified separately. Video validation decodes the exported file and checks duration, dimensions, and audio/video bytes.

## Credits and license

Original application code and generated soundtrack composition: MIT, see `LICENSE`.

Sample photos are supplied under the [Unsplash license](https://unsplash.com/license), separately from the code license:

- Golden retriever: https://images.unsplash.com/photo-1552053831-71594a27632d
- Cat: https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba

AI model: [onnx-community/depth-anything-v2-small](https://huggingface.co/onnx-community/depth-anything-v2-small), Apache-2.0. Runtime: [Transformers.js](https://github.com/huggingface/transformers.js), Apache-2.0. Playwright is a development-only dependency, Apache-2.0. Their respective licenses apply; model weights are downloaded on demand and are not included in this repository.
