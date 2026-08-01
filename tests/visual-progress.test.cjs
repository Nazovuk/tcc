const assert = require("node:assert/strict");
const fs = require("node:fs");
const { normalizeVisualPhotos, normalizeVisualComparison, visualPhotoCount, photographedCheckIns, visualComparisonState } = require("../lib/visual-progress.ts");

const photo = (id, view) => ({ view, storagePath: `user/${id}/${view}/opaque-file`, capturedAt: "2026-08-01T08:00:00.000Z", width: 1200, height: 1600, fileSizeBytes: 12000, mimeType: "image/jpeg", pose: "relaxed", lighting: "front-lit", cameraHeight: "mid", distance: "standard", framing: "full-body" });
const first = { id: "check-in-1", date: "2026-07-01", bodyWeightKg: 80, waistCm: 90, createdAt: "2026-07-01T08:00:00.000Z", visualPhotos: { front: photo("check-in-1", "front"), side: photo("check-in-1", "side") } };
const second = { id: "check-in-2", date: "2026-08-01", bodyWeightKg: 79, waistCm: 88, createdAt: "2026-08-01T08:00:00.000Z", visualPhotos: { front: photo("check-in-2", "front") } };

assert.equal(visualPhotoCount(first), 2);
assert.equal(visualPhotoCount({ visualPhotos: { front: {} } }), 0, "invalid storage metadata is ignored");
assert.equal(normalizeVisualPhotos(first.visualPhotos, first.id, first.date).front.storagePath, first.visualPhotos.front.storagePath);
assert.equal(normalizeVisualPhotos({ front: { ...photo(first.id, "front"), storagePath: "other-user/not-the-check-in/front/file" } }, first.id, first.date), undefined, "unrelated photo paths are rejected");
assert.equal(normalizeVisualComparison({ poseComparable: true, notes: "same setup" }).poseComparable, true);
assert.deepEqual(photographedCheckIns([second, first]).map((item) => item.id), ["check-in-1", "check-in-2"]);
assert.equal(visualComparisonState([]).kind, "empty");
assert.equal(visualComparisonState([first]).kind, "single");
assert.equal(visualComparisonState([first, second]).kind, "ready");

const editor = fs.readFileSync("components/measurement-entry-editor.tsx", "utf8");
const panel = fs.readFileSync("components/visual-progress-panel.tsx", "utf8");
const slots = fs.readFileSync("components/visual-photo-slots.tsx", "utf8");
const migration = fs.readFileSync("supabase/migrations/20260801130000_visual_progress_private_photos.sql", "utf8");
const route = fs.readFileSync("app/api/body-checkins/[checkInId]/photos/[view]/route.ts", "utf8");
const cleanup = fs.readFileSync("lib/visual-photo-cleanup.ts", "utf8");
assert.match(editor, /VisualPhotoSlots/);
assert.match(slots, /Photos are optional/);
assert.match(panel, /Compare photos/);
assert.match(panel, /No AI analysis/);
assert.match(migration, /public = false/);
assert.match(migration, /10485760/);
assert.match(migration, /image\/jpeg.*image\/png.*image\/webp/);
assert.match(migration, /alter table public\.body_measurements add column if not exists visual_photos jsonb/);
assert.doesNotMatch(migration, /create policy/i, "the migration creates no public Storage policy");
assert.doesNotMatch(migration, /revoke\s+all\s+on\s+table\s+storage\.objects/i, "the migration does not revoke shared Storage privileges");
assert.doesNotMatch(migration, /storage\.objects/i, "unrelated Storage objects privileges remain untouched");
assert.match(route, /export async function POST/);
assert.match(route, /export async function GET/);
assert.match(route, /export async function DELETE/);
assert.match(route, /createSignedUrl/);
assert.match(route, /createSupabaseAdminClient/);
assert.match(route, /createSupabaseServerClient/);
assert.doesNotMatch(panel, /data:image/);
assert.match(cleanup, /VISUAL_PHOTO_BUCKET/);

console.log("visual progress metadata, privacy boundary, and comparison states passed");
