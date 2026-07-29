const assert = require("assert");
const fs = require("fs");
const ts = require("typescript");
const vm = require("vm");

function transpile(source) {
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
}

function loadSeed() {
  let code = fs.readFileSync("data/seed.ts", "utf8");
  code = code.replace(/import[^;]+;\n/, "").replace(/export const /g, "const ");
  code += "\nmodule.exports = { workoutTemplates };";
  const sandbox = { module: { exports: {} } };
  sandbox.exports = sandbox.module.exports;
  vm.runInNewContext(transpile(code), sandbox);
  return sandbox.module.exports.workoutTemplates;
}

function loadMedia() {
  let code = fs.readFileSync("lib/exercise-media.ts", "utf8");
  code = code.replace(/import[^;]+;\n/, "");
  const sandbox = { module: { exports: {} } };
  sandbox.exports = sandbox.module.exports;
  vm.runInNewContext(transpile(code), sandbox);
  return sandbox.module.exports;
}

const templates = loadSeed();
const { getExerciseMedia } = loadMedia();
const exercises = templates.flatMap((template) => template.exercises);

assert.strictEqual(exercises.length, 42);

for (const exercise of exercises) {
  const media = getExerciseMedia(exercise);
  assert.strictEqual(media.exerciseId, exercise.id, `${exercise.id}: exercise id`);
  assert.ok(media.thumbnailSrc.startsWith("data:image/svg+xml"), `${exercise.id}: thumbnail`);
  assert.ok(media.demonstrationSrc.startsWith("data:image/svg+xml"), `${exercise.id}: demo`);
  assert.ok(media.fallbackSrc.startsWith("data:image/svg+xml"), `${exercise.id}: fallback`);
  assert.ok(media.alt.length >= 10, `${exercise.id}: alt`);
  assert.ok(media.primaryMuscles.length >= 1, `${exercise.id}: primary muscles`);
  assert.ok(media.equipment.length >= 1, `${exercise.id}: equipment`);
  assert.ok(media.formCues.length >= 3, `${exercise.id}: form cues`);
  assert.strictEqual(media.mediaType, "two-position-original-svg", `${exercise.id}: media type`);
  assert.strictEqual(media.qualityStatus, "approved", `${exercise.id}: quality approved`);
  assert.strictEqual(media.attribution.source, "original-generated", `${exercise.id}: source`);
  assert.match(media.attribution.licence, /Project-owned/, `${exercise.id}: licence`);
}

{
  const representativePatterns = {
    "shoulder-press": "overhead-press",
    "low-incline-cable-fly": "cable-fly",
    "leg-press": "leg-press",
    "leg-curl": "leg-curl",
    "seated-calf": "seated-calf",
    "chin-tuck": "chin-tuck",
    "thoracic-extension": "thoracic",
    "hip-90-90": "hip-rotation",
    "ankle-knee-to-wall": "ankle-mobility",
    "wall-slide": "wall-slide",
    "doorway-stretch": "doorway-stretch"
  };
  for (const [exerciseId, pattern] of Object.entries(representativePatterns)) {
    const exercise = exercises.find((item) => item.id === exerciseId);
    assert.strictEqual(getExerciseMedia(exercise).pattern, pattern, `${exerciseId}: identifiable movement pattern`);
  }
}

{
  const fallback = getExerciseMedia({
    id: "unconfigured-exercise",
    name: "Unconfigured Exercise",
    muscleGroup: "mobility"
  });
  assert.strictEqual(fallback.mediaType, "two-position-original-svg");
  assert.strictEqual(fallback.qualityStatus, "placeholder-incomplete");
}

console.log("media coverage tests passed");
