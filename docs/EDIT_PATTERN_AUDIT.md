# TCC Edit-Pattern Audit

## Interaction standard

Use a full page or wizard for creation and long multi-section configuration; use `ResponsiveDialog` for bounded edits where retaining list context helps; use a confirmation dialog for destructive actions; and keep one- or two-control settings inline.

| Flow | Current file | Current pattern | Recommendation | Priority | Reason and risk |
| --- | --- | --- | --- | --- | --- |
| Programme metadata and setup | `components/programme-library.tsx` | Four-step wizard | Keep full-page wizard | None | It is multi-section and affects programme structure. Moving it to a dialog would make mobile review and validation harder. |
| Workout-day edit | `components/programme-library.tsx` | Inline expanded card | Migrate to `ResponsiveDialog` | High | A bounded four-field edit currently elongates the day list and loses scanning context. Risk: preserve draft-only state and day order. |
| Exercise edit | `components/programme-library.tsx` | Responsive dialog | Keep `ResponsiveDialog` | Complete | The new pattern preserves card context, focus and scroll position. |
| Exercise creation | `components/programme-library.tsx` | Inline form in wizard | Keep inline | None | Creation is already scoped to a selected workout day and remains part of the builder flow. |
| Exercise and workout-day removal | `components/programme-library.tsx` | Native confirmation plus historical safeguards | Confirmation dialog | Medium | Destructive actions should not rely on browser wording. Risk: preserve historical-removal rules. |
| Equipment profile create/edit | `components/equipment-profiles-list.tsx`, `components/equipment-profile-editor.tsx` | List swaps to editor | Migrate edit to `ResponsiveDialog`; retain create as dedicated editor | High | Profile edits are bounded but currently replace the useful list context. Risk: equipment constraints make the dialog tall on mobile. |
| Equipment profile deletion | `components/equipment-profiles-list.tsx` | In-component confirmation | Keep confirmation dialog | None | Correct destructive pattern; only future visual convergence is needed. |
| User profile | `components/profile-editor.tsx` | Inline Settings card | Keep full Settings section | Low | Several personal fields and validation benefit from a stable, scrollable settings context. |
| Units | `components/units-editor.tsx` | Inline Settings card | Keep inline | None | Two quick preferences; a dialog would add friction. |
| Initial Assessment | `components/initial-assessment-editor.tsx` | Dedicated Settings editor | Keep full Settings section | None | Long baseline form and first-time setup context justify a dedicated surface. |
| Add/Edit Check-in | `components/measurement-entry-editor.tsx` | Responsive dialog | Keep in unified check-in dialog | High | The bounded check-in flow keeps measurements, notes and optional camera-first photos together while preserving Body context. |
| Historical body check-in edit | `app/page.tsx` | Inline advanced check-in form | Migrate to `ResponsiveDialog` | Highest | It is a bounded edit launched from a history list, and inline expansion is the same context-loss issue that prompted Exercise Edit. Risk: retain tombstone/stale-cloud protection and stable IDs. |
| Historical body check-in deletion | `app/page.tsx` | Native confirmation | Migrate to confirmation dialog | High | Destructive synced data needs consistent focus, wording and double-submit protection. |
| Advanced check-in | `app/page.tsx` | Inline disclosure/editor | Keep inline disclosure | Low | It is an optional multi-section capture flow, not a bounded edit. |
| AI Coach consent and report deletion | `components/ai-coach.tsx` | Local modal/inline confirmation | Keep confirmation/dialog pattern | Low | Consent and deletion are respectively gated and destructive; convergence can happen with the shared dialog later. |
| AI Coach configuration | `components/ai-coach.tsx` | Inline settings | Keep inline | None | Quick, contextual settings controls. |
| Cloud account deletion | `components/account-settings.tsx` | Inline typed confirmation | Keep confirmation dialog | None | High-risk account action requires explicit typed confirmation, not a generic edit dialog. |
| Cloud import | `components/account-settings.tsx` | Inline import panel | Keep full Settings flow | Low | Potentially broad data mutation requires persistent context and reporting. |
| Backup restore | `components/backup-restore-panel.tsx` | Guided multi-step panel | Keep full Settings flow | None | Validation, preview, recovery and undo are not bounded edits. |
| Backup export | `app/page.tsx` | One-shot action | No edit capability | None | No user-authored state is edited. |

## Recommended next migration sprints

1. **Historical body check-in edit and delete**: move the existing stable-ID edit form into `ResponsiveDialog` and replace browser deletion confirmation with an accessible confirmation dialog. This is the highest-value inconsistency after Exercise Edit.
2. **Equipment Profile edit and delete convergence**: retain creation as its existing dedicated form, but open existing profiles in the shared dialog and align destructive confirmation behaviour.
3. **Workout-day edit and removal**: move the small day editor into `ResponsiveDialog`, then replace the native removal confirmation while retaining the existing history checks.
