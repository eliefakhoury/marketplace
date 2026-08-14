---
name: Helper injection scope trap
description: When injecting code before a `return (` anchor in a large file with multiple components, the anchor can match an inner sub-component, placing the helpers in the wrong function scope.
---

## The Rule
Before injecting code before `return (`, always verify which function/component that `return` belongs to by:
1. `grep -n "^function \|^export default function\|^const [A-Z]"` to list all component declarations
2. Confirm the target component starts BEFORE the anchor line

## Why
DealerPage.tsx has ~10 sub-components (FloatingChatWidget, ReviewsList, CoverCarousel…) each with their own `return (<>…)`. A Python `.replace(insert_before, helpers + insert_before, 1)` matched the FIRST occurrence — inside FloatingChatWidget — not DealerPage. The helpers were in scope for FloatingChatWidget only, causing `ReferenceError: _renderHoraires is not defined` at runtime.

## How to Apply
- When you must inject via Python, use a UNIQUE anchor string that includes a comment or variable name specific to the target component (e.g. a distinctive variable only present in that component's body).
- After injection, run `grep -n "helperName"` and verify the line number is AFTER the component's declaration line.
- Prefer `Edit` with a uniquely identified surrounding context over Python regex replacement for large files.
