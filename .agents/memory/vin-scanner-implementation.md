---
name: VIN Scanner implementation notes
description: Key decisions and gotchas from building the VIN barcode scanner into the AutoMoto sell flow
---

## Final working stack
- **Frontend barcode detection**: `@sec-ant/barcode-detector` polyfill — wraps native BarcodeDetector (Chrome/Edge) and falls back to ZXing via CDN for Firefox/Safari. No local WASM bundling.
- **Vite plugins added**: `vite-plugin-wasm` + `vite-plugin-top-level-await` (installed but not actually needed for the polyfill; the CDN approach sidesteps Vite WASM issues entirely).
- **Backend VIN decode route**: `GET /api/vin/:vin` — no `requireAuth`. It's a public lookup endpoint (just proxies RapidAPI with the API key server-side).

## Libraries that failed and why
- `@zxing/browser` v0.23 — throws `non-ReaderException` on every frame for 2D formats (PDF417, Aztec); buggy internal readers.
- `@undecaf/zbar-wasm` — WASM module fails to initialize in Vite dev server; `scanImageData` throws `{}` on every call even after adding `vite-plugin-wasm`.
- Native `BarcodeDetector` alone — works on Chrome/Edge but Firefox/Safari don't support it; users saw "Navigateur non compatible".

## Carte grise barcode format
French carte grise (certificat d'immatriculation) uses a **PDF417 2D barcode** (not Code39). The decoded text contains vehicle data as a formatted string; the VIN regex `/[A-HJ-NPR-Z0-9]{17}/i` extracts the 17-char VIN from it.

## Key bug: requireAuth on VIN route
The route was registered with `requireAuth` which caused 401s even for logged-in users whose session cookie wasn't forwarded. Removed — VIN decode is a public lookup.

**Why:** VIN decoding doesn't touch user data; requiring auth adds friction and breaks scanner UX since the error surfaces as a generic API error rather than an auth prompt.
