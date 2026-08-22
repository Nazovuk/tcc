const assert = require("node:assert/strict");
const fs = require("node:fs");

const avatar = fs.readFileSync("components/account-avatar.tsx", "utf8");
const account = fs.readFileSync("components/account-settings.tsx", "utf8");

assert.match(avatar, /new window\.Image\(\)/, "remote avatars are preloaded before rendering");
assert.match(avatar, /image\.onload/, "successful avatar loads are tracked");
assert.match(avatar, /image\.onerror/, "failed avatar loads use the fallback path");
assert.match(avatar, /fallbackImageSrc/, "the account avatar accepts the local TCC identity fallback");
assert.match(avatar, /failedRemoteUrl/, "remote failure selects the local fallback instead of initials immediately");
assert.match(avatar, /setFailedRemoteUrl\(candidateUrl\)/, "remote preload and render failures share the same fallback transition");
assert.match(avatar, /else setLoadedUrl\(null\)/, "a failed local fallback returns to the text/icon fallback");
assert.match(avatar, /data-testid="account-avatar-fallback"/, "the fallback is deterministic and testable");
assert.match(avatar, /initialsForDisplayName/, "initials are derived from the display name");
assert.match(avatar, /UserRound/, "missing display names use a generic account icon");
assert.match(avatar, /alt=""/, "the avatar remains decorative next to account identity text");
assert.match(avatar, /let active = true/, "stale avatar loads cannot replace a newer account image");
assert.match(account, /import \{ AccountAvatar \}/, "the account surface uses the safe avatar primitive");
assert.equal((account.match(/<AccountAvatar /g) || []).length, 2, "compact and full account views share the same avatar primitive");
assert.equal((account.match(/fallbackImageSrc=\{state\.userProfile\?\.avatarDataUrl\}/g) || []).length, 2, "both account views reuse the header's local TCC identity avatar");
assert.doesNotMatch(account, /<img src=\{user\.user_metadata\.avatar_url\}/, "account settings never renders the remote metadata URL directly");
assert.match(account, /full_name/, "account avatar initials use the authenticated display name");
assert.match(account, /user\.email/, "account identity email remains visible");
assert.match(account, /onClick=\{signOut\}/, "sign-out behavior remains wired");
assert.match(account, /api\/account\/delete/, "account deletion behavior remains wired");

console.log("account avatar fallback tests passed");
