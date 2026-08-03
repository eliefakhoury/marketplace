# AutoMoto API Reference

Base URL: `/api`

All authenticated endpoints require: `Authorization: Bearer <token>`

---

## Authentication

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/auth/otp/request` | — | Send a WhatsApp OTP to a phone number |
| POST | `/auth/otp/verify` | — | Verify OTP, receive session token |
| GET | `/auth/me` | ✅ | Get the currently logged-in user |
| POST | `/auth/logout` | ✅ | Invalidate current session |

### POST /auth/otp/request
```json
// Request
{ "phone": "+2250123456789" }

// Response 200
{ "message": "OTP sent via WhatsApp" }
```

### POST /auth/otp/verify
```json
// Request
{ "phone": "+2250123456789", "otp": "482910" }

// Response 200
{
  "token": "a3f9...64hexchars",
  "user": { "id": 1, "phone": "+2250123456789", "name": null, "role": "user" }
}
```

---

## Users

| Method | Path | Auth | Description |
|---|---|---|---|
| PATCH | `/users/me` | ✅ | Update own profile (name, email, avatarUrl) |
| GET | `/users/:userId/listings` | — | Public listings by a specific user |

---

## Listings

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/listings` | — | Browse listings (filters: vehicleType, make, minPrice, maxPrice, condition, location, sort, page, limit) |
| POST | `/listings` | ✅ | Create a new listing (status starts as `pending`) |
| GET | `/listings/featured` | — | Sponsored/featured listings |
| GET | `/listings/recent` | — | Most recent live listings |
| GET | `/listings/summary` | — | Counts by type, top makes — for homepage |
| GET | `/listings/makes` | — | Distinct makes (optionally filtered by vehicleType) |
| GET | `/listings/my` | ✅ | Own listings (filter by status: all/pending/live/rejected) |
| GET | `/listings/:id` | — | Single listing detail |
| PATCH | `/listings/:id` | ✅ | Update own listing (resets to `pending` for re-review) |
| DELETE | `/listings/:id` | ✅ | Delete own listing |
| POST | `/listings/:id/images` | ✅ | Add an image URL to a listing |
| POST | `/listings/:id/view` | — | Increment view counter |

### Listing object
```json
{
  "id": 1,
  "title": "Toyota Corolla 2019",
  "make": "Toyota",
  "model": "Corolla",
  "year": 2019,
  "price": 5500000,
  "mileage": 45000,
  "location": "Abidjan",
  "vehicleType": "car",
  "condition": "used",
  "description": "...",
  "images": ["https://..."],
  "status": "live",
  "isFeatured": false,
  "isTopCategory": false,
  "views": 42,
  "createdAt": "2026-08-01T10:00:00Z",
  "seller": { "id": 1, "name": "Kofi", "phone": "+2250123456789" },
  "dealer": null
}
```

### Filters for GET /listings
| Param | Type | Example |
|---|---|---|
| vehicleType | `car` \| `van` \| `motorbike` \| `ev` | `car` |
| make | string | `Toyota` |
| model | string (partial match) | `Corolla` |
| minPrice | number | `1000000` |
| maxPrice | number | `8000000` |
| minYear | number | `2015` |
| maxYear | number | `2023` |
| condition | `new` \| `used` | `used` |
| location | string (partial match) | `Abidjan` |
| sort | `price_asc` \| `price_desc` \| `mileage_asc` \| `recent` | `price_asc` |
| page | number | `1` |
| limit | number (max 100) | `20` |

---

## Dealers

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/dealers` | — | Browse dealerships (filter: location, page, limit) |
| POST | `/dealers` | ✅ | Register a new dealership (status: `pending`) |
| GET | `/dealers/featured` | — | Featured/spotlight dealers |
| GET | `/dealers/my` | ✅ | Own dealership profile |
| GET | `/dealers/:id` | — | Single dealer profile |
| PATCH | `/dealers/:id` | ✅ | Update own dealer profile |
| GET | `/dealers/:id/listings` | — | Live listings for a dealer |
| GET | `/dealers/:id/stats` | ✅ | Dashboard stats (counts, total views) |
| POST | `/dealers/:id/staff` | ✅ | Add a staff member by phone number |
| DELETE | `/dealers/:id/staff/:staffId` | ✅ | Remove a staff member |

---

## Payments

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/payments/listing-fee` | ✅ | Record 10,000 XOF listing fee payment |
| POST | `/payments/premium` | ✅ | Record premium feature payment (sponsored_banner or top_category) |
| GET | `/payments/my` | ✅ | Own payment history |

### POST /payments/listing-fee
```json
{ "listingId": 1, "reference": "WAVE-TXN-123" }
```

### POST /payments/premium
```json
{
  "listingId": 1,
  "featureType": "sponsored_banner",
  "durationDays": 7,
  "reference": "WAVE-TXN-456"
}
```

---

## Admin (requires `role: "admin"`)

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/admin/listings` | 🔒 Admin | List all listings (filter by status) |
| PATCH | `/admin/listings/:id/status` | 🔒 Admin | Approve or reject a listing |
| GET | `/admin/users` | 🔒 Admin | List all users (search by phone) |
| PATCH | `/admin/users/:id` | 🔒 Admin | Update user role or ban status |
| GET | `/admin/dealers` | 🔒 Admin | List all dealerships (filter by status) |
| PATCH | `/admin/dealers/:id/status` | 🔒 Admin | Approve or reject a dealership |
| GET | `/admin/stats` | 🔒 Admin | Platform-wide stats dashboard |

### PATCH /admin/listings/:id/status
```json
{ "status": "live" }
// or
{ "status": "rejected", "rejectionReason": "Images are too blurry" }
```

---

## Error responses

All errors return:
```json
{ "error": "Human-readable error message" }
```

| Status | Meaning |
|---|---|
| 400 | Validation error (missing/invalid fields) |
| 401 | Not authenticated (missing or expired token) |
| 403 | Authenticated but not authorized (wrong role, not your resource) |
| 404 | Resource not found |
| 409 | Conflict (e.g. already have a dealership) |
| 500 | Server error |
