---
name: DealerPage TDZ trap
description: Why a const TDZ crash in DealerPage looks like a data-loading failure, not a code error
---

## The rule
Any `const` that spreads or references `h2InlineStyle` (declared at line ~2238 in DealerPage.tsx) **must be placed after that declaration**. Never insert derived style objects above it.

**Why:** DealerPage has an early-return loading skeleton at line ~1867:
```tsx
if (dealerLoading) { return <Skeleton />; }
```
This early return executes *before* any `const` declarations that come after it in the function body. So a TDZ violation in a `const` at line 2061 (before `h2InlineStyle` at 2238) only triggers *after* data loads and `dealerLoading` becomes false — at that point the component crashes and React remounts it, which re-fires the data fetch and puts it back in loading state. The net effect looks exactly like the page being "stuck loading", not like a ReferenceError.

**How to apply:** After adding any new style object that derives from `h2InlineStyle`, grep for its line number and confirm it is numerically after `h2InlineStyle`'s line. If not, move it. The scalar `louerTitle*` vars (which only read from `disp`) are safe anywhere after `disp` is declared (~line 1911).
