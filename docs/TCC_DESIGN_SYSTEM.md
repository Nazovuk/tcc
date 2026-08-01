# TCC Design System 1.0

## Principles

TCC is focused, calm, technical, trustworthy, athletic, and premium. The UI prioritises the current task or metric, then supporting data, then status and technical metadata. It avoids neon effects, gradients, decorative charts, and dense dashboard chrome.

## Foundations

Semantic tokens live in `app/globals.css`:

- Backgrounds: `--tcc-bg-app`, `--tcc-bg-surface`, `--tcc-bg-surface-elevated`, `--tcc-bg-inset`
- Borders/text: `--tcc-border-subtle`, `--tcc-border-strong`, `--tcc-text-primary`, `--tcc-text-secondary`, `--tcc-text-muted`
- Semantics: `--tcc-accent-primary`, `--tcc-accent-active`, `--tcc-success`, `--tcc-warning`, `--tcc-danger`, `--tcc-focus`
- Spacing: 4, 8, 12, 16, 20, 24, and 32px roles
- Radius: control 6px, card 8px, pill full
- Controls: compact 36px, standard 44px, large 52px

## Typography

Use `tcc-page-title`, `tcc-page-description`, and `tcc-section-title` for page hierarchy. Use `tcc-metric-label`, `tcc-metric-value`, and `tcc-metric-detail` for data. Captions and technical context use muted text. Measurements, dates, and chart values should use tabular numerals where practical.

## Surfaces

- `tcc-card`: primary application section
- `tcc-card-primary`: highlighted current metric or action
- `tcc-inset`: supporting value/summary surface
- `tcc-row`: interactive row or compact disclosure surface
- ResponsiveDialog: elevated overlay surface

## Controls

`TccButton` provides `primary`, `secondary`, `outline`, `danger`, and `danger-outline` variants in compact, standard, and large sizes. Buttons must retain text labels for meaningful actions; icons supplement scanning rather than replace unfamiliar commands.

`tcc-input` standardises field height, inset surface, focus ring, and invalid state. Labels remain visible; placeholder-only fields are not permitted.

`tcc-tabs` is for segmented navigation. Primary tabs use lime selection; secondary tabs use elevated-surface selection.

## Data and status

`TccMetricTile` renders a label, tabular value, unit, and supporting detail. Unknown data displays `—` with `No record`, never a fabricated zero.

`TccBadge` supports success/active, warning/attention/recovery, neutral/holding/optional, and progress/latest tones. Each label must convey its meaning in text.

`TccNotice` supports information, error, and success. `TccEmptyState` has a short title, one sentence, and at most one primary action.

## Dialogs and tooltips

Use `ResponsiveDialog` for bounded edits and confirmations where keeping the originating context visible helps. It provides focus trapping, focus return, escape/backdrop handling, body scroll lock, safe-area padding, and a mobile bottom sheet.

Tooltips use the elevated dark surface, restrained border, tabular values, and deterministic placement. Critical information must not be hover-only.

## Charts

Charts use thin subdued horizontal guides, aqua lines, compact nodes, a distinct latest point, a thin active focus ring, and unit-aware accessible summaries. No gradients, area fills, vertical grids, decorative legends, or permanent labels.

## Responsive and accessibility rules

- Use the shared safe-area shell and bottom-navigation clearance.
- Stack content before shrinking important controls below usable touch targets.
- Preserve native semantics for details, buttons, inputs, tabs, and dialogs.
- Use `:focus-visible` with `--tcc-focus`; do not remove focus without an equivalent.
- Reduced motion suppresses nonessential animation globally.
- Keep desktop page content within `--tcc-content-max` where the current screen supports it.

## Anti-patterns

- Do not create raw one-off aqua button classes for secondary actions.
- Do not use raw server errors as user-facing messages.
- Do not replace a semantic status with colour alone.
- Do not create a new modal when `ResponsiveDialog` fits.
- Do not force all cards, charts, or tab roles into identical layouts.

## Migration guidance

Use the primitives for new work immediately. Migrate legacy screens only during a focused feature or UX pass, preserving behaviour, data paths, and native semantics. See `TCC_DESIGN_SYSTEM_AUDIT.md` for deferred areas.

## Settings integration standard

Settings integrations use a three-level model: **Summary row -> ResponsiveDialog -> hidden technical diagnostics**.

- Level 1 shows the service name, a concise `On`, `Off`, or `Needs attention` status, optional last-updated context, and a full-row affordance.
- Level 2 places details, configuration, retryable errors, connection actions, and destructive management inside a `ResponsiveDialog`.
- Level 3 keeps tokens, identifiers, API details, raw errors, and other diagnostics out of normal UI; those belong in logs or an explicit future diagnostic mode.

Use status rows instead of toggles for accounts and authorisations. A toggle is appropriate only when a service can genuinely be enabled or disabled immediately without an external consent or connection flow. Connection rows should use a stable touch target, separated rows, right-aligned semantic status, and a chevron hidden from assistive technology when the row label already describes the action. Destructive actions belong in a separated dialog section and retain confirmation.

Health integrations should verify automatically when a connection dialog opens and the last verification is stale, and before a sync when the server requires it. Do not expose manual infrastructure-test controls in ordinary Settings. Future integrations such as Apple Health, Garmin, notifications, or external storage should follow the same summary-row and detail-dialog pattern without exposing technical diagnostics.

## Visual Progress standard

Visual Progress is a private, manual comparison surface. Use compact view slots, `ResponsiveDialog` for preview/comparison, explicit baseline selection, and text states for empty/single/ready data. Never place image bytes, data URLs, public URLs, or signed URLs in durable state. Do not use imagery to imply body-fat, posture, or training judgements, and do not send photos to a provider without a separate future consent flow.
