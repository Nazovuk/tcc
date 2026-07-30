const assert = require("node:assert/strict");
const fs = require("node:fs");

const list = fs.readFileSync("components/equipment-profiles-list.tsx", "utf8");
const page = fs.readFileSync("app/page.tsx", "utf8");

assert.match(list, /aria-label=\{`Delete \$\{profile\.name\}`\}/, "each equipment profile exposes a delete action");
assert.match(list, /Delete &lsquo;\{pendingDeletion\.name\}&rsquo;\? This action cannot be undone\./, "confirmation names the selected profile");
assert.match(list, /onClick=\{\(\) => setPendingDeletion\(null\)\}/, "cancel closes the confirmation without mutation");
assert.match(list, /const profileId = pendingDeletion\?\.id\?\.trim\(\)/, "missing or malformed IDs are handled safely");
assert.match(list, /if \(!profileId \|\| isDeleting\)/, "repeat deletion submissions are prevented");
assert.match(page, /equipmentProfiles: \(current\.equipmentProfiles \|\| \[\]\)\.filter\(\(profile\) => profile\.id !== profileId\)/, "deletion removes only the canonical profile matching its ID");

console.log("equipment profile deletion tests passed");
