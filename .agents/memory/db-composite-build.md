---
name: DB composite build required
description: lib/db has composite:true tsconfig — must emit .d.ts before consuming packages can typecheck
---

## Rule
Run `pnpm --filter @workspace/db exec tsc -p tsconfig.json` before typechecking any package that references `@workspace/db` via project references.

**Why:** lib/db sets `"composite": true` and `"emitDeclarationOnly": true`. TypeScript project references require the referenced package to have emitted declaration files in `dist/`. Without this step, the api-server typecheck cannot resolve any exported member from `@workspace/db`.

**How to apply:** After any change to lib/db schema files, rebuild the DB package first, then typecheck downstream packages.
