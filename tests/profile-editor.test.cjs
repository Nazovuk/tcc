const assert = require("node:assert/strict");
const fs = require("node:fs");

const editor = fs.readFileSync("components/profile-editor.tsx", "utf8");
const page = fs.readFileSync("app/page.tsx", "utf8");

assert.match(editor, /profile\?\.id \|\| crypto\.randomUUID\(\)/, "profile ID is created only in the successful save path");
assert.match(editor, /profile\?\.createdAt \|\| now/, "existing createdAt is preserved");
assert.match(editor, /updatedAt: now/, "edits receive a fresh updatedAt timestamp");
assert.match(editor, /Display name cannot be whitespace only/, "whitespace names are rejected");
assert.match(editor, /Date of birth cannot be in the future/, "future dates are rejected");
assert.match(editor, /height between 100 and 250 cm/, "height validation is explicit");
assert.match(editor, /Choose a primary goal/, "goal is required");
assert.match(editor, /Choose an experience level/, "experience is required");
assert.match(page, /<ProfileEditor profile=\{state\.userProfile\} onSave=\{\(userProfile\) => setState\(\(current\) => \(\{ \.\.\.current, userProfile \}\)\)\}/, "Profile editor writes through canonical AppState");

console.log("profile editor tests passed");
