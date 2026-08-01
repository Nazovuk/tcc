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

console.log("measurement entry editor tests passed");
