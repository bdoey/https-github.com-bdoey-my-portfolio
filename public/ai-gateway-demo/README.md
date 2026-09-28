# BANK AI Gateway: reference architecture and interactive demo

A concept design for routing a bank's AI traffic through one governed gateway (LiteLLM), with an interactive request simulator and an admin console. BANK is a placeholder for any regulated bank, and all data is simulated.

## What's in it

| File | Purpose |
|---|---|
| `index.html` | The page: three tabs (Architecture, Send a request, Admin console) |
| `styles.css` | All styling, with light and dark themes |
| `data.js` | Simulated usage data, generated from a fixed seed |
| `console.js` | The admin console |
| `demo.js` | The request simulator and diagram animation |
| `app.js` | Tab switching and the theme button |

No framework, no build step, no dependencies. The only external request is Google Fonts.

## Run it locally

Open `index.html` in a browser. That's it.

## Deploy to Vercel

**As its own site (simplest):**

1. Put this folder in a GitHub repo (or use it as the repo root).
2. In Vercel, choose **Add New → Project**, import the repo, set **Framework Preset** to **Other**, and leave the build command empty.
3. Deploy. Vercel serves `index.html` at the root.

Or from this folder with the Vercel CLI:

```bash
npx vercel
```

**Inside an existing portfolio site:** copy the folder into the site's static directory (for Next.js, `public/ai-gateway/`). Link to it with a trailing slash, `/ai-gateway/`, or as `/ai-gateway/index.html`, so the relative paths to the CSS and JS files resolve.

## Deep links

- `/#architecture` — the reference architecture
- `/#demo` — the request simulator
- `/#console` — the admin console
