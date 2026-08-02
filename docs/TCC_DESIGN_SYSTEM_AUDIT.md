# TCC Design System Audit

## Audit summary

TCC uses a dark, compact, mobile-first interface with a consistent visual direction but historically repeated its styling inline. The preferred standard is now expressed through semantic tokens and `tcc-*` primitives in `app/globals.css`, with lightweight React wrappers in `components/tcc-ui.tsx`.

## Repeated patterns found

| Area | Existing pattern | Standard now applied | Migration status |
| --- | --- | --- | --- |
| Major sections | `rounded-lg border border-white/10 bg-white/[0.06] p-4` | `tcc-card` | Today Health, Progress metrics, Google Health Settings, Account, and Measurement History migrated; remaining screens deferred |
| Highlighted surfaces | aqua/moss bordered cards | `tcc-card-primary`, semantic notices | Progress chart/load card uses the compatible surface role |
| Actions | Inline aqua, white, and ember button strings | `tcc-btn` variants and sizes | Today Health migrated; remaining actions documented for staged adoption |
| Metric values | Local `Metric` implementations | `tcc-metric` / `TccMetricTile` | Today Health and Strength metrics migrated |
| Status labels | Multiple rounded pill strings | `tcc-badge` tone roles | Available for progressive migration |
| Forms | Similar input sizing and focus rings, with local differences | `tcc-input` and shared focus token | New or touched forms should use it; existing complex forms deferred |
| Tabs | Several compact segmented controls | primary/secondary `tcc-tabs` roles | Defined; existing controls retain current behaviour pending a focused tab migration |
| Dialogs | `ResponsiveDialog` plus older inline overlays | `ResponsiveDialog` remains the standard | Dialog surface/focus styling migrated; legacy overlays deferred |
| Loading | spinner and pulse variants | `tcc-skeleton` and button loading state | Today Health migrated |
| Empty/error/success | One-off cards and paragraphs | `TccEmptyState`, `TccNotice` | Today Health migrated; other flows deferred |
| Charts | Strength and Body SVGs differ | shared chart typography, grid, focus and tooltip rules | Strength chart migrated; Body chart is a later focused migration |

## Consistency findings

- Card radius is consistently close to 8px, while controls use 6px. The tokens preserve that distinction.
- Control heights vary between 36px, 40px, 44px, and 52px. The system now defines compact, standard, and large roles.
- White alpha surfaces and `night` insets are repeated throughout. They now map to surface and inset roles.
- Headings are generally strong but have one-off font sizes. Page, section, metric, and caption roles are now documented.
- Existing status colour semantics are mostly meaningful: aqua for connected/informational, moss for completed/active, ember for attention/destructive. Lime remains reserved for active navigation and selected states.
- The current Strength chart is the preferred chart standard. Its specialised SVG geometry remains appropriate.

## Deferred migrations

1. Programme wizard forms: high value but long, validation-heavy flows; migrate controls in a dedicated form pass.
2. Measurement History and advanced check-in: preserve native disclosure semantics while replacing local surface/action strings.
3. AI Coach and Backup/Restore: migrate notices, controls, and legacy overlays after focused interaction review.
4. Body chart: adopt shared chart tokens without forcing it into Strength geometry.
5. Inline legacy overlays in `app/page.tsx`: replace only after confirming focus-return and confirmation behaviour against `ResponsiveDialog`.

## Accessibility findings

- Existing tab roles and dialog focus traps are sound; the system adds a shared visible focus treatment and reduced-motion guard.
- Native `<details>` remains preferred for measurement and advanced-check-in disclosure.
- Empty/error states should keep a clear next action and must never expose raw service errors.
- Measurements, dates, and chart values use tabular numerals where visual scanning benefits.

## Settings architecture standard

The permanent Settings rule is: **Summary row -> ResponsiveDialog -> hidden technical diagnostics**.

Settings should present one compact, separated connection card rather than full administration panels. Each row contains the integration name, concise supporting copy, a right-aligned text status (`On`, `Off`, or `Needs attention`), and a keyboard/touch-accessible affordance. Use status badges rather than toggles for sign-in and authorisation because those states depend on external sessions or consent. A toggle is reserved for an immediate local preference.

ResponsiveDialog is the Level 2 surface for account details, cloud actions, health categories, retries, sync controls, disconnect, and destructive account management. Destructive actions remain separated and confirmed. Technical diagnostics such as tokens, scopes, provider IDs, endpoint names, database metadata, and raw error codes remain Level 3 and are available only through logs or a future explicit diagnostic mode.

Google Health verification is automatic when its detail dialog opens and verification is stale, and as part of normal server-side refresh before sync when required. The ordinary UI must not expose a `Test connection` action. Future integrations must use the same three-level model and preserve independent loading, error, retry, and stale-status behaviour.

## Visual Progress audit note

The Visual Progress implementation follows the established card and dialog language while keeping the photo surface quiet. Capture is optional, comparisons are explicit, and Visual Progress AI is separately opted in with a consent dialog and cautious structured observations only; no inferred body-composition status is shown. Storage paths, provider calls and signed URLs remain server-side concerns; the UI receives only an expiring URL when a user opens a comparison.
