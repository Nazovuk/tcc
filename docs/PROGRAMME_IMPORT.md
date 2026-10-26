# Programme-only import

Plan → Manage programmes → Import programme accepts a JSON object with `format: "tcc-programme-v1"`, `programme` and optional `equipmentProfiles`. It is not a full backup. Runtime progression, sessions, health/profile records and other root domains are rejected.

The programme contains new globally unique programme/template/exercise IDs and complete authored prescriptions. IDs already used in canonical programmes, recorded history or progression are rejected. New instances use exact history identity; they cannot adopt orphan results through display-name matching. Import adds an Available programme when another programme already exists. Activation remains explicit. Existing equipment profiles are reused by normalized name without replacing their configuration, and the resulting prescriptions must fit that stored configuration.

Validation is read-only. Confirmation requires a current exported JSON backup. The UI revalidates against current state on confirmation; old historical domains are retained. A full backup restore still replaces state and must not be used as a programme-only import shortcut.

## Dates and load meaning

- New authored programmes can use a start date and inclusive exact `endDate`, including a partial final week. Exact end wins over duration. Existing week/legacy goal boundaries remain unchanged unless the owner explicitly authors an exact end.
- `loadMetadata.loadBasis` distinguishes `including-sled` from `external-plates`. Omission keeps legacy external-plate semantics. No sled mass or conversion is inferred. A basis change on a result-backed exercise requires a new exercise identity.
- `incrementVerified: false` prevents automatic increases, reductions and deload load changes. The UI can accept a positively verified displayed-load step; it never invents a machine ladder.
- `loadKind` distinguishes `bodyweight`, `mobility` and unquantified `band` resistance. Numeric compatibility zeros are sentinels, not measured kg. New non-load results omit attempted/performed kg fields and do not drive weight progression.
- `calibrationRequired` blocks Done/Fail until an initial positive, equipment-compatible target is entered. `referenceWeightKg` is an optional reported reference, not a calibrated target. Initial calibration changes the new authored prescription and initializes its runtime state without creating history; result-backed targets cannot be recalibrated through this path.
- A new instance's Fail records the attempt without inventing performed load. Legacy result fallbacks are retained.

The ordinary Gym DB RDL is distinct from the fixed-load Home pump prescription. New chest-supported DB rows use per-dumbbell metadata; old ambiguous records are not rewritten. New movements without supplied matching media clearly show an unavailable reference. Existing assets are reused only for the same movement.

Private import payloads and backups must remain outside Git and public QA artifacts. Software validation does not verify a user's reported loads, physical machine steps or training readiness. Home mobility doses and other training decisions must be finalized before the actual import.
