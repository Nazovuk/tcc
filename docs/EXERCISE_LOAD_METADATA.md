# Exercise Load Metadata

Physical load metadata is owned by the static seeded exercise catalogue in `lib/exercise-load-catalogue.ts`. Programme-specific or equipment-specific overrides may live on an exercise's optional `loadMetadata` field; the user does not configure these mechanics in the workout UI.

Displayed-load semantics are explicit: barbells and plate-loaded machines use total external load, dumbbells use kg per dumbbell, and selectorised or cable movements use the selected stack value. Per-side and symmetric loading metadata converts a physical plate step into a displayed total step.

Reachability precedence is: exact runtime/equipment load list, explicit equipment-profile metadata, canonical exercise metadata, equipment-family physical rule, then the safe legacy fallback. Exact lists therefore never invent intermediate loads, and legacy generic increments cannot override stronger metadata.

Manual and progressive modes share the same reachability helper. Progressive logic decides whether to increase, hold or reduce; the equipment layer decides the reachable target. Historical workout loads are never rewritten. Manufacturer-specific stacks and user-facing equipment setup remain out of scope.

## Seeded ambiguous movements

The following mappings are deliberately family-level where the seed prescription does not identify a specific machine or loading setup:

| Exercise ID | Family mapping | Decision |
| --- | --- | --- |
| `leg-press` | `plate-loaded-machine` | Explicit: the machine alternative and total-load progression support this family. |
| `bulgarian-split-squat` | `dumbbell-pair` | Safe fallback: the standard day does not name equipment; the separate Saturday pump entry explicitly names two dumbbells. |
| `chest-supported-row` | `selectorised-machine` | Safe fallback: the movement and low-back-fatigue note do not identify a specific loading mechanism. |
| `back-extension` | `fixed-weight` | Safe fallback: the prescription does not identify a machine, barbell or dumbbell setup. |
| `standing-calf` | `selectorised-machine` | Safe fallback: the seed names the movement but not its machine/loading mechanism. |
| `seated-calf` | `selectorised-machine` | Safe fallback: the seed names the movement but not its machine/loading mechanism. |
| `single-leg-calf-pump` | `dumbbell-pair` | Explicit: the note says to hold a 10 kg dumbbell when possible; progression remains disabled for the pump entry. |
| `superset-arms` | `cable-stack` | Family made explicit: the seeded alternative is explicitly cable-only; the combined target remains generic. |

These entries do not encode manufacturer-specific stacks or user-specific equipment constraints. A programme-level equipment profile can provide stronger runtime load limits when available.

## New catalogue instances and fixed home dumbbells

The legacy Bulgarian split squat pump and dumbbell RDL pump seed records store 20 kg as the combined load of two fixed 10 kg dumbbells. New catalogue selections use the canonical 10 kg per-dumbbell prescription, 10 kg per-dumbbell ceiling and the known 0/10 kg load choices. Existing authored programmes and historical loads are not migrated or rewritten. Linked per-dumbbell instances validate against the per-dumbbell equipment limit, not the pair's combined total.
