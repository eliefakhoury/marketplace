---
name: GlobalVIN API integration
description: How the GlobalVIN VIN decoder is called — endpoint, auth, and request format
---

# GlobalVIN API

**Endpoint:** `POST https://api.globalvin.co/v1/api/vin`

**Auth:** API key goes in the **request body** as `api_key`, NOT in an Authorization header.

```json
{ "vin": "WBA3A5C50CF256034", "api_key": "<GLOBALVIN_API_KEY>" }
```

**Secret name:** `GLOBALVIN_API_KEY`

**Why body auth:** Discovered by probing — the server requires `api_key` in the body; Bearer header auth returns 404 for all routes.

**Response shape:** Normalise across `data`, `vehicle`, `result`, or root keys — the route code handles all variants.

**Fallback:** NHTSA vPIC (`GET https://vpic.nhtsa.dot.gov/api/vehicles/decodevinvalues/{VIN}?format=json`) runs automatically when GlobalVIN returns no usable data.

**Known limitation:** Locally-assigned African/Ivorian chassis numbers (WMI not in ISO 3779 registry, e.g. MBH…) are not decodable by any public API. This is expected behaviour, not a bug.
