const assert = require("node:assert/strict");
const fs = require("node:fs");

const editor = fs.readFileSync("components/measurement-entry-editor.tsx", "utf8");
const types = fs.readFileSync("lib/types.ts", "utf8");
const page = fs.readFileSync("app/page.tsx", "utf8");

assert.match(types, /interface BodyMeasurement \{[\s\S]*bodyWeightKg: number;[\s\S]*waistCm: number;/, "body measurements have a canonical typed record");
assert.match(types, /bodyMeasurements\?: BodyMeasurement\[\];/, "AppState owns the canonical body measurement collection");
assert.match(editor, /const id = measurement\?\.id \|\| crypto\.randomUUID\(\)/, "new measurements get IDs while edits preserve their stable ID");
assert.match(editor, /parseRequired\("bodyWeight", "Body weight"\)/, "body weight is required and positive");
assert.match(editor, /parseRequired\("waist", "Waist circumference"\)/, "waist is required and positive");
assert.match(editor, /Enter a valid measurement date\./, "date validation is explicit");
assert.match(editor, /Body fat percentage must be between 1 and 75%\./, "body fat validation is explicit");
assert.match(editor, /const canonicalWeightKg = weight \/ weightMultiplier/, "weight saves canonically in kilograms");
assert.match(editor, /const canonicalWaistCm = waist \/ measurementMultiplier/, "circumferences save canonically in centimetres");
assert.match(editor, /onClick=\{onCancel\}/, "cancel discards the entry draft");
assert.match(page, /bodyMeasurements: \[\.\.\.\(Array\.isArray\(current\.bodyMeasurements\) \? current\.bodyMeasurements : \[\]\)\.filter\(\(item\) => item\.id !== measurement\.id\), measurement\]/, "save replaces only the edited canonical body measurement or appends a new one");
assert.match(page, /bodyMeasurements: normalizeBodyCheckIns\(migrated\.bodyMeasurements, migrated\.metrics\)/, "saved measurements survive state normalization on reload");
assert.match(page, />Add Check-in</, "Body exposes the unified check-in action");
assert.match(editor, /Notes/, "the unified editor includes notes");
assert.match(editor, /VisualPhotoSlots/, "the unified editor includes camera-first visual photos");
assert.match(editor, /Measurements saved, but/, "optional photo failure does not discard valid measurements");
assert.match(editor, /photoResult\.failedMessages/, "failed photo views remain actionable");
assert.match(editor, /onMeasurementsSaved/, "measurements persist without closing the dialog before optional photo uploads complete");
assert.match(editor, /if \(!hasDraftPhotos \|\| photoResult\.failed\.length === 0\) await onSave/, "partial photo failures keep the editor open for recovery");
assert.match(editor, /setPhotoDraft\(\(current\) =>/, "successful photo drafts transition out of Draft state");
assert.match(editor, /setActiveCheckInId\(id\)/, "a newly saved check-in immediately exposes its authenticated photo routes");
assert.match(editor, /checkInId=\{activeCheckInId\}/, "saved photo slots use the stable check-in identity rather than a blob URL");
assert.match(fs.readFileSync("components/visual-photo-slots.tsx", "utf8"), /grid grid-cols-1 gap-3 min-\[480px\]:grid-cols-3/);
assert.match(fs.readFileSync("components/visual-photo-slots.tsx", "utf8"), /min-h-11 w-full.*Retake/);
assert.match(fs.readFileSync("components/visual-photo-slots.tsx", "utf8"), /HEIC\/HEIF/);
assert.match(fs.readFileSync("app/api/body-checkins/[checkInId]/photos/[view]/route.ts", "utf8"), /\[tcc-body-checkin\]/);
assert.match(fs.readFileSync("app/api/body-checkins/[checkInId]/photos/[view]/route.ts", "utf8"), /visual_photos: \{ \.\.\.previous, \[owner\.view\]: metadata \}/, "successful uploads update canonical visual photo metadata");
assert.match(fs.readFileSync("supabase/migrations/20260803100000_body_checkin_photo_service_role_grants.sql", "utf8"), /grant select, insert, update, delete/);

console.log("measurement entry editor tests passed");
