---
name: Staff PIN gate pitfalls
description: Races and stale-closure traps in the dealer portal PIN gate and PIN entry UIs
---

# Staff PIN gate (dealer portal)

- Gate lives in `StaffPinGate.tsx`, wraps portal routes in `DealerShell`; it re-locks by mounting in `'locked'` state whenever the staff record has a PIN.
- **Never skip early while async deps load.** The gate must stay in `'init'` (spinner blocks children) while: (1) `useAuth().isLoading` is true — `isAuthenticated` is `!!meData` and reads false during load; (2) `dealerId` from `useGetMyDealer` is still null. Skipping on either renders the portal with no PIN check.
  - **Why:** two successive bugs shipped from exactly this: `!dealerId → skip` and `!isAuthenticated → skip` both fired during loading on remount.
  - **How to apply:** in any auth/permission gate, distinguish "still loading" (wait) from "definitively absent" (skip).
- **`customFetch` returns the PARSED BODY, not a Response.** It resolves with data on 2xx and throws `ApiError` (with `.status`) on non-2xx. Any `r.ok`/`r.status` check on its result reads undefined — this silently broke the gate lookup, PIN save, and PIN verify in one session. Branch on the thrown error's `.status` instead.
- **Fail closed on lookup errors.** Only a definitive 404 (no staff record) or resolved-unauthenticated may skip the gate; network/5xx/429 must land in a blocking error+retry state, never render children. Also guard against stale async responses when identity/dealer changes mid-request.
- **PIN entry UIs must not compare/submit inside onChange.** DealerDashboardPage is ~17K lines and re-renders slowly; onChange closures go stale (digits land in the wrong array, comparisons read incomplete state). Correct pattern: a ref mirrors the current step synchronously, and a `useEffect` on the filled array triggers the save after commit (same pattern as `PinSetupScreen`).
- **PIN reset flow:** self-service via WhatsApp OTP (`.../staff/me/pin/reset-request` + `reset-verify`); reset codes live in `otp_sessions` under a purpose-scoped key `pinreset:{dealerId}:{phone}` so they never collide with login OTPs; verify consumes atomically (DELETE…RETURNING) and both endpoints are per-user rate-limited. Dev bypass code `000000` works when Twilio unconfigured. Owner/manager reset = DELETE `/staff/:staffId/pin`.
- Owner has a `dealer_staff` row (`role='owner'`, lazily inserted in `GET /dealers/my`), so the gate applies to owners too; owner PIN-change entry points must not be hidden behind `!isOwner`.
