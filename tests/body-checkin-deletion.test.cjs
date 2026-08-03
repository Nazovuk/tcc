const assert = require("node:assert/strict");
const fs = require("node:fs");

const route = fs.readFileSync("app/api/body-checkins/[checkInId]/route.ts", "utf8");
const cleanup = fs.readFileSync("lib/visual-photo-cleanup.ts", "utf8");
const editor = fs.readFileSync("components/measurement-entry-editor.tsx", "utf8");
const page = fs.readFileSync("app/page.tsx", "utf8");

assert.match(editor, /Delete check-in/, "saved check-ins expose a secondary delete action inside the edit flow");
assert.match(page, /title="Delete check-in"/, "deletion opens a dedicated confirmation dialog");
assert.match(page, /Measurements, notes and all private progress photos/, "confirmation explains the complete destructive scope");
assert.match(page, /disabled=\{deletingCheckIn\}/, "deletion prevents duplicate confirmation clicks");
assert.match(page, /onDeleteBodyMeasurement\(deletingMeasurement\)/, "successful server deletion updates Body immediately");
assert.match(page, /The check-in was deleted, but one photo could not be cleaned up\./, "partial storage cleanup is surfaced without hiding successful data deletion");

assert.match(route, /export async function DELETE/, "the server exposes a check-in deletion route");
assert.match(route, /createSupabaseServerClient\(\).*auth\.getUser/s, "the route authenticates with the current server session");
assert.match(route, /\.eq\("user_id", user\.id\)[\s\S]*\.eq\("client_id", checkInId\)/, "ownership is verified server-side against the authenticated user");
assert.match(route, /\.neq\("user_id", user\.id\)/, "cross-user resources return a concealed result");
assert.match(route, /alreadyAbsent: true/, "repeated deletion returns a safe idempotent result");
assert.match(route, /storedVisualPhotos\(checkIn, checkIn\.client_id, checkIn\.local_date\)/, "both canonical and legacy photo metadata are included in cleanup");
assert.match(route, /update\(\{ photo_metadata: null, visual_photos: null \}\)/, "both canonical and legacy photo metadata are cleared before record deletion");
assert.match(route, /delete\(\)[\s\S]*\.eq\("user_id", user\.id\)[\s\S]*\.eq\("client_id", checkIn\.client_id\)/, "only the owned check-in row is deleted");
assert.match(route, /cleanupIncomplete/, "missing or failed object cleanup never blocks canonical record deletion");

assert.match(cleanup, /deleteCheckInVisualPhotoObjects/, "check-in cleanup is a focused reusable helper");
assert.match(cleanup, /const prefix = `\$\{userId\}\/\$\{checkInId\}`/, "cleanup is constrained to the owned check-in prefix");
assert.match(cleanup, /Object\.values\(knownPaths\)/, "metadata-known Front, Side and Back objects are included");
assert.match(cleanup, /await walk\(prefix\)/, "all persisted private objects below the check-in prefix are discovered for deletion");

console.log("body check-in deletion tests passed");
