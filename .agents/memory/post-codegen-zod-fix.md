---
name: Post-codegen Zod v3 patch
description: After every orval codegen run, lib/api-zod/src/generated/api.ts contains Zod v4 methods that crash the api-server at runtime. Must be patched before restarting.
---

## Rule
After running `cd lib/api-spec && pnpm exec orval --config orval.config.ts`, immediately run:

```bash
sed -i 's/zod\.int()/zod.number().int()/g; s/zod\.url()/zod.string().url()/g' lib/api-zod/src/generated/api.ts
```

**Why:** orval generates Zod v4 syntax (`zod.int()`, `zod.url()`) but the project pins Zod v3 (`zod@3.x`). These methods don't exist in v3 and cause a `TypeError: (void 0) is not a function` crash at api-server startup.

**How to apply:** Run the sed one-liner immediately after every codegen invocation, before restarting the api-server workflow. There are typically ~68 occurrences per run.

## Also: zod in api-server routes
The api-server bundle does NOT include `zod` as a direct dependency — `import { z } from "zod"` will fail with `Could not resolve "zod"`. Always import validation schemas from `@workspace/api-zod` instead (e.g. `SetListingOfferBody`, `RenewListingBody`, etc.).
