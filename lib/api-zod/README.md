# API Zod Schemas (lib/api-zod)

Auto-generated **Zod v3 validation schemas** for all AutoMoto API request/response shapes.

> ⚠️ **Do not edit `src/generated/` by hand.** All changes will be overwritten by codegen.
> To add or change schemas, edit `lib/api-spec/openapi.yaml` and run codegen.

## Usage in the API server

Import schemas by their generated name (`<OperationPascal>Body` for request bodies):

```typescript
import { CreateListingBody, UpdateListingBody, AdminUpdateListingStatusBody } from '@workspace/api-zod';

router.post('/listings', requireAuth, async (req, res) => {
  const parsed = CreateListingBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  // parsed.data is fully typed
});
```

## Naming conventions

| Pattern | Example |
|---|---|
| Request body | `CreateListingBody`, `VerifyOtpBody` |
| Path params | `GetListingParams`, `DeleteListingParams` |
| Query params | `GetListingsQueryParams`, `GetMyListingsQueryParams` |
| Response | `GetListingsResponse`, `GetListingResponse` |
