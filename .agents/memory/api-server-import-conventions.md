---
name: API server import conventions
description: Import path conventions for api-server routes — middleware folder name, no .js suffix needed.
---

## Rule
Inside `artifacts/api-server/src/routes/*.ts`, always use these import paths:

- Middleware: `from "../middlewares/auth"` — the folder is **middlewares** (plural), NOT `middleware`
- Lib utilities: `from "../lib/notifications"`, `from "../lib/twilio"`, etc. — no `.js` extension; esbuild handles ESM extension resolution
- DB helpers: `from "@workspace/db"` — use workspace alias, not relative path

**Why:** esbuild (the bundler used in `artifacts/api-server/build.mjs`) resolves `.js` extensions fine for relative imports when `allowJs` is true, but the folder name mismatch (`middleware` vs `middlewares`) causes a hard build failure. The `.js` suffix is optional because esbuild adds it automatically.

**How to apply:** Any new route file added under `src/routes/` must use `../middlewares/auth` (not `../middleware/auth.js`).
