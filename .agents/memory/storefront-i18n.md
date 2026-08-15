---
name: Storefront i18n system
description: How the dealer storefront language selector and t() translation function work
---
- `storefrontI18n.ts` (pages/dealer/): dictionary keyed by FRENCH source strings → {en,es,pt,de,zh}; `makeSfT(lang)` returns t(); fr = identity; unknown key falls back to French. Case-sensitive keys.
- Selectable languages derive from displayOptions.languesParlees (JSON string array of French names). Arabic intentionally excluded — no RTL layout support yet.
- Tab components (About/Blog/Guide/Vehicles) take optional `t` prop defaulting to identity; DealerPage passes `t={t}`.
- **Rules:** translate only fixed UI chrome, never dealer-authored content; where a string is both a filter VALUE and a label, translate only at render; day abbreviations render via `t(r.day)` (stored data stays French — don't `.map(t)` the FR_DAYS arrays or the today-comparison breaks); never name a local var/param `t` in these components (shadowing).
- Storefront tab slugs: home=`annonces`, catalogue=`vehicules`, about=`apropos` — testers checking "the vehicles tab" must use `?tab=vehicules`.
- Visitor language persisted in localStorage `sf-lang`, cross-dealer by design.
