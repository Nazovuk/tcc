const assert = require("node:assert/strict");
const fs = require("node:fs");

const profile = fs.readFileSync("components/profile-editor.tsx", "utf8");
const avatar = fs.readFileSync("components/avatar-editor.tsx", "utf8");
const slots = fs.readFileSync("components/visual-photo-slots.tsx", "utf8");
const page = fs.readFileSync("app/page.tsx", "utf8");
const types = fs.readFileSync("lib/types.ts", "utf8");

assert.match(types, /avatarDataUrl\?: string/, "avatar is part of the canonical user profile");
assert.match(profile, /AvatarEditor/, "Profile owns the avatar editor");
assert.match(avatar, /createObjectURL/, "avatar accepts a local image before saving");
assert.match(avatar, /toDataURL\("image\/jpeg", 0\.86\)/, "avatar is cropped and compressed locally");
assert.match(avatar, /Avatar zoom/, "avatar scale can be adjusted");
assert.match(avatar, /Avatar horizontal position/, "avatar horizontal crop can be adjusted");
assert.match(avatar, /Avatar vertical position/, "avatar vertical crop can be adjusted");
assert.match(page, /state\.userProfile\?\.avatarDataUrl/, "header reads the saved avatar");
assert.match(page, /Profile avatar placeholder/, "header has an accessible fallback");
assert.match(slots, /Don't show again/, "photo guidance has a persistent-dismissal control");
assert.match(slots, /onGuidanceDismissedChange/, "guidance dismissal is written through canonical state");
assert.match(page, /photoGuidanceDismissed/, "Settings exposes the guidance preference");

console.log("profile avatar and photo guidance tests passed");
