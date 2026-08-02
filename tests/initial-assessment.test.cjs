const assert = require("node:assert/strict");
const fs = require("node:fs");
require("./register-typescript.cjs");

const { migratePackage2State } = require("../lib/state-migration.ts");
const { hasEstablishedTrainingHistory } = require("../lib/initial-assessment.ts");
const editor = fs.readFileSync("components/initial-assessment-editor.tsx", "utf8");
const types = fs.readFileSync("lib/types.ts", "utf8");
const page = fs.readFileSync("app/page.tsx", "utf8");

assert.match(types, /interface InitialAssessment \{ id: string; bodyWeightKg: number; waistCm: number;/, "AppState has one canonical assessment shape with required baseline fields");
assert.match(types, /initialAssessment\?: InitialAssessment;/, "AppState owns the optional canonical initial assessment");
assert.match(editor, /parseRequired\("bodyWeight", "Body weight"\)/, "body weight is required and positive");
assert.match(editor, /parseRequired\("waist", "Waist circumference"\)/, "waist circumference is required and positive");
assert.match(editor, /Body fat percentage must be between 1 and 75%\./, "body fat validation is explicit");
assert.match(editor, /bodyWeightKg: weight \/ weightMultiplier/, "weight persists canonically in kilograms");
assert.match(editor, /waistCm: waist \/ measurementMultiplier/, "measurements persist canonically in centimetres");
assert.match(editor, /Measurement date/, "assessment captures the physical measurement date");
assert.match(editor, /assessmentCompletedAt: now/, "assessment entry time is stored separately");
assert.match(types, /measurementDate\?: string/, "assessment supports a historical measurement date");
assert.doesNotMatch(editor, /toFixed\(/, "opening an existing assessment does not round and rewrite its values");
assert.match(editor, /function cancel\(\)[\s\S]*setDraft\(draftFromAssessment/, "cancel restores the saved assessment without persisting a draft");
assert.match(page, /const saveAssessment = .*setState\(\(current\) => \(\{ \.\.\.current, initialAssessment \}\)\)/, "save changes only the canonical initial assessment field");

const assessment = { id: "baseline", bodyWeightKg: 88, waistCm: 94, bodyFatPct: 24, createdAt: "2026-07-30T00:00:00.000Z", updatedAt: "2026-07-30T00:00:00.000Z" };
assert.deepEqual(migratePackage2State({ initialAssessment: assessment }).initialAssessment, assessment, "migration preserves an existing initial assessment for reload");
assert.equal(hasEstablishedTrainingHistory({ programmes: [{ id: "p" }], sessions: [], bodyMeasurements: [], progression: {} }), true, "programme history marks an established user");
assert.equal(hasEstablishedTrainingHistory({ programmes: [], sessions: [], bodyMeasurements: [], progression: {} }), false, "new users without history remain unestablished");

console.log("initial assessment tests passed");
