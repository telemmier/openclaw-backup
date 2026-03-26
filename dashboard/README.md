# Idris Dashboard

A small React-powered control surface for Idris, optimized for the bridge.

## Highlights

- Modern layout with a fixed sidebar (React + HTM) so you can jump between summary, identity, memory, git, gateway, work log, dispatch, and developer workflow views without reloading.
- Idris has a stylized avatar (generated via OpenAI DALL·E 3) in the top-left of the sidebar so you always know who’s watching the ship.
- `/api/dashboard` exposes the workspace identity, user notes, soul file, gateway JSON, git status, and recent memory files (with snippets) so the React UI can fetch fresh data in the background.
- The hero panel shows live gateway status, memory count, and git health plus a `Refresh` button that polls the API without touching the entire page.
- Memory entries are interactive; click on a snippet from the list to reveal its contents.
- The Work Log and Dispatch panels surface what was done, when, and which models handled it.
- The Dev Cycle view orchestrates PM → Lead → Reviewer → UX → QA workflows with a mix of Opus-4.6, Codex-5.3, and Gemini-3.1-pro.
- Client-side errors and fetch failures are recorded via `/api/log`, so I get alerted if something breaks on the browser side.

## Building & running

```bash
cd /home/zakwhich/.openclaw/workspace/dashboard
npm install   # installs Express plus React, ReactDOM, HTM, and esbuild
npm run build # bundles React into public/app.js (runs automatically before start)
npm start     # launches the Express server
```

The server listens on `0.0.0.0:4040` by default, with built assets in `public/app.js`. Once you have the Windows port proxy/firewall rule in place, you can reach the dashboard via `http://<windows-ip>:4040` from any LAN device.
