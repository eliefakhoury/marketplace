---
name: Text-assist input presets
description: Spellcheck/auto-capitalize conventions for all marketplace text inputs
---
- `src/lib/textAssist.ts` exports `proseProps` (spellCheck+autoCapitalize sentences), `nameProps` (words, no spellcheck), `plainProps` (all off — emails/phones/URLs/codes/search). Spread presets BEFORE local props so explicit attributes win.
- `capSentences(s)` uppercases sentence-start letters (accent-aware, idempotent) but skips protected tokens (emails/@, scheme://, www., domain.tld) via whole-token lookahead. Wired onBlur on prose fields only; always compose with existing onBlur, never replace.
- **Never** apply capSentences to values compared against fixed strings (e.g. report-reason selection in MessagesPage) or names/slugs/SEO keywords.
- New text inputs in DealerPage/DealerDashboardPage/MessagesPage/tab components should spread one of the presets.
