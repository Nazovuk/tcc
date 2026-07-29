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
  assert.match(media.thumbnailSrc, /^\/exercise-media\/optimized\/cards\/.+\.webp$/, `${exercise.id}: card path`);
  assert.match(media.guideSrc, /^\/exercise-media\/optimized\/guides\/.+\.webp$/, `${exercise.id}: guide path`);
  assert.ok(fs.existsSync(`public${media.thumbnailSrc}`), `${exercise.id}: card asset exists`);
  assert.ok(fs.existsSync(`public${media.guideSrc}`), `${exercise.id}: guide asset exists`);
  assert.ok(media.alt.trim().length >= 3, `${exercise.id}: alt`);
  assert.ok(media.primaryMuscles.length >= 1, `${exercise.id}: primary muscles`);
  assert.ok(media.equipment.length >= 1, `${exercise.id}: equipment`);
  assert.ok(media.formCues.length >= 3, `${exercise.id}: form cues`);
  assert.strictEqual(media.mediaType, "static-image", `${exercise.id}: media type`);
  assert.strictEqual(media.qualityStatus, "approved-user-supplied", `${exercise.id}: quality approved`);
  assert.strictEqual(media.attribution.source, "user-supplied", `${exercise.id}: source`);
  assert.match(media.attribution.licence, /User-supplied/, `${exercise.id}: licence`);
}

{
  const fallback = getExerciseMedia({
    id: "unconfigured-exercise",
    name: "Unconfigured Exercise",
    muscleGroup: "mobility"
  });
  assert.strictEqual(fallback.mediaType, "none");
  assert.strictEqual(fallback.qualityStatus, "incomplete");
}

const page = fs.readFileSync("app/page.tsx", "utf8");
assert.match(page, />TCC<\/h1>/, "TCC branding present");
assert.ok(!page.includes("22 Oct Transformation"), "legacy header identity removed");
assert.ok(!fs.readFileSync("lib/exercise-media.ts", "utf8").includes("data:image/svg+xml"), "abstract SVG media removed");

console.log("media coverage tests passed");
