---
name: API server no hot-reload
description: The api-server dev workflow keeps running old code after edits; restart required.
---

The `artifacts/api-server: API Server` dev workflow does not watch source files. After editing any api-server code, the running process keeps serving the old behavior with no error or warning.

**Why:** Rental notification wording changes appeared "not working" for ~50 minutes because the server had never reloaded them — the same PID served requests the whole session.

**How to apply:** After any change under `artifacts/api-server/`, call WorkflowsRestart on `artifacts/api-server: API Server` before testing or debugging "why isn't my change live". The Vite marketplace workflow DOES hot-reload; only the API server needs manual restarts.
