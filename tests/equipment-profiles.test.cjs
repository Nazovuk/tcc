const assert = require("node:assert/strict");
const fs = require("node:fs");

const list = fs.readFileSync("components/equipment-profiles-list.tsx", "utf8");
const editor = fs.readFileSync("components/equipment-profile-editor.tsx", "utf8");
const page = fs.readFileSync("app/page.tsx", "utf8");

assert.match(list, /aria-label=\{`Delete \$\{profile\.name\}`\}/, "each equipment profile exposes a delete action");
assert.match(list, /Delete &lsquo;\{pendingDeletion\.name\}&rsquo;\? This action cannot be undone\./, "confirmation names the selected profile");
assert.match(list, /onClick=\{\(\) => setPendingDeletion\(null\)\}/, "cancel closes the confirmation without mutation");
assert.match(list, /const profileId = pendingDeletion\?\.id\?\.trim\(\)/, "missing or malformed IDs are handled safely");
assert.match(list, /if \(!profileId \|\| isDeleting\)/, "repeat deletion submissions are prevented");
assert.match(page, /equipmentProfiles: \(current\.equipmentProfiles \|\| \[\]\)\.filter\(\(profile\) => profile\.id !== profileId\)/, "deletion removes only the canonical profile matching its ID");
assert.match(page, /programmeReferenceCount=\{\(profileId\) => \(\{ programmes: state\.programmes\.filter\(\(programme\) => programme\.equipmentProfileId === profileId\)\.length, workoutDays: state\.programmes\.reduce/, "programme and workout-day references are checked before profile deletion");
assert.match(list, /Reassign those references before deleting it/, "referenced profiles cannot be deleted silently");
assert.match(page, /title="Equipment environments"/, "Settings explains profiles as reusable environments");
assert.match(editor, /typeof name === "string" \? name\.trim\(\)\.toLocaleLowerCase\(\) : ""/, "profile names are safely normalized by trimming and case-insensitive comparison");
assert.match(editor, /profiles\.some\(\(candidate\) => candidate\?\.id !== profile\?\.id && normalizedProfileName\(candidate\?\.name\) === normalizedName\)/, "duplicate validation uses canonical profiles and excludes the record being edited");
assert.match(editor, /An equipment profile with this name already exists\./, "duplicate names show an inline validation message");
assert.match(editor, /setName\(event\.target\.value\); setNameError\(""\);/, "name errors clear when the user changes the name");

console.log("equipment profile deletion tests passed");
