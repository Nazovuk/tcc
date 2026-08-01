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
assert.match(avatar, /onPointerMove/, "avatar crop responds to direct drag");
assert.match(avatar, /setPointerCapture/, "avatar crop captures active pointers during direct manipulation");
assert.match(avatar, /releasePointerCapture/, "avatar crop releases pointers safely");
assert.match(avatar, /objectPosition/, "avatar preview positions the source image inside the crop");
assert.match(avatar, /touch-none/, "avatar crop disables browser gesture interception");
assert.match(avatar, /onWheel/, "avatar crop responds to wheel zoom");
assert.match(avatar, /pointers = useRef/, "touch pinch state is isolated from canonical profile state");
assert.match(avatar, /Reset crop/, "avatar crop can be reset");
assert.doesNotMatch(avatar, /Avatar horizontal position/, "permanent position sliders are removed");
assert.match(page, /state\.userProfile\?\.avatarDataUrl/, "header reads the saved avatar");
assert.match(page, /Profile avatar placeholder/, "header has an accessible fallback");
assert.match(slots, /Don't show again/, "photo guidance has a persistent-dismissal control");
assert.match(slots, /onGuidanceDismissedChange/, "guidance dismissal is written through canonical state");
assert.match(page, /photoGuidanceDismissed/, "Settings exposes the guidance preference");
assert.match(page, /<h1 className="text-base font-bold text-moss">TCC<\/h1>/, "header brand uses the existing moss token");
assert.match(page, /by Nazov Ventures/, "brand attribution remains unchanged");

console.log("profile avatar and photo guidance tests passed");
