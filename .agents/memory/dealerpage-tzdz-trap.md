---
name: DealerPage TDZ trap
description: Why a const TDZ crash in DealerPage looks like a data-loading failure, not a code error
---

## The rule
In DealerPage.tsx there is an early-return skeleton at line ~1867 (`if (dealerLoading) return <Skeleton />`). Every `const` is evaluated only when execution reaches it — so a TDZ violation between lines 1868 and the component's return only fires *after* data loads. The net effect looks like the page "stuck loading", not a ReferenceError.

There are **two known hazard zones** in DealerPage:

### 1. `_sysTabs` (line ~1965) — uses displayOptions-derived values
Any `const` read from `disp` (displayOptions) that is referenced inside `_sysTabs` **must be declared between `disp` (~line 1911) and `_sysTabs` (~line 1965)**. Do not put it further down.
- Example victim: `louerTitle` was declared at line 2054, used in `_sysTabs` at 1967 → TDZ crash.
- Safe zone: immediately after `const disp = (...)()` (line ~1916).

### 2. `h2InlineStyle` (line ~2238) — style objects that spread it
Any `const` that spreads or references `h2InlineStyle` must be declared **after line 2238**. Do not place derived style objects before it.
- Example victim: `louerH2Style` was declared at line 2061, spread `h2InlineStyle` at 2238 → TDZ crash.

**How to apply:** After adding any new `const` that reads from `disp` or spreads `h2InlineStyle`, grep for its line number and confirm it sits in the correct zone. Both violations look identical to the user: storefront stuck on the loading skeleton with no visible JS error.
