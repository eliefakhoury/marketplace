---
name: Storefront heading icon system
description: How dealer storefront H2/H3 heading icons are stored, uploaded, and rendered so they follow the global icon color scheme and sizes
---

# Storefront heading icon system

## The rule
Every H2/H3 heading icon (name from WHY_ICON_OPTIONS or an uploaded image URL) is stored as a **top-level displayOptions key** (blogTitleIcon, blogSubtitleIcon, guideTitleIcon, guideSubtitleIcon, contactTitleIcon, reviewsTitleIcon, reviewsFormTitleIcon, whySectionIcon, descriptionTitleIcon, descriptionSubtitleIcon) or a **per-card field** (`icon`, `subtitleIcon`, `sectionTitleIcon`). Never nest icons inside `*TitleStyle` objects — those are wiped by the global typography save; top-level icon keys must survive it.

**Rendering**: always via `renderWhyIcon(value, icoH2IcnCls)` inside `<span className={icoH2Cls} style={icoH2InlBoxStyle}>` (H3: icoH3Cls/icoH3BoxStyle/icoH3IcnCls) so icons follow global iconBgColor/iconFgColor + iconSizeH2/H3. `renderWhyIcon` handles both icon names and image URLs — never write a second renderer.

**Uploading (dashboard)**: replicate the descriptionTitleIcon picker pattern (WHY_ICON_OPTIONS grid + "Aucune" + "Importer" hidden file input) using the `uploadImage()` helper. A reusable `SectionTitleIconPicker` component exists in DealerDashboardPage for section-header rows.

## Traps
- FAQ grouping payloads (`_faqSec` in DealerPage, faq-group in DealerAboutTab) must explicitly carry `sectionTitleIcon` from the originating card — grouping constructs new objects and silently drops unlisted fields.
- The real section-header (sectionTitle) editor lives in TypographySection across 4 card lists (home/main/blog/guide), NOT the per-question FAQ row in InfoPageEditor.
- Tab components (Blog/Guide/About) receive icoH2*/icoH3* as props; adding a render site may require extending the props interface and all DealerPage call sites.
