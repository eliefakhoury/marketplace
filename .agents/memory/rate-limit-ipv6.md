---
name: express-rate-limit IPv6 keyGenerator
description: How to safely use custom keyGenerators with express-rate-limit v8 to avoid IPv6 bypass and startup errors
---

express-rate-limit v8 validates keyGenerator functions at startup and throws `ERR_ERL_KEY_GEN_IPV6` if the source contains `req.ip` or `request.ip` without calling `ipKeyGenerator`.

**Rule:** Always import and use `ipKeyGenerator` from `express-rate-limit` when falling back to IP.

**Why:** IPv6 users can bypass limits if the raw `req.ip` string is used directly — `/128` vs `/56` subnet normalisation matters. The validation is a startup-time throw (not just a warning).

**How to apply:**
```typescript
import rateLimit, { ipKeyGenerator } from "express-rate-limit";

const limiter = rateLimit({
  keyGenerator: (req) => {
    const phone = (req.body as any)?.phone as string | undefined;
    return phone ? `phone:${phone}` : ipKeyGenerator(req.ip ?? "");
  },
});
```
Also add `skip: () => process.env.NODE_ENV === "test"` so tests don't hit limits.
