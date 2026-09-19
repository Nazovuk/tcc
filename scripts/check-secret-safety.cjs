const { execFileSync } = require("node:child_process");
const fs = require("node:fs");

const errors = [];
const workingFiles = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" }).trim().split("\n").filter(Boolean);
const trackedEnvironmentFiles = workingFiles.filter((file) => /(^|\/)\.env(?:\.|$)/.test(file));
if (trackedEnvironmentFiles.some((file) => file !== ".env.example")) {
  errors.push(`Tracked environment file is not allowed: ${trackedEnvironmentFiles.filter((file) => file !== ".env.example").join(", ")}`);
}

const ignoredEnvironmentFiles = execFileSync("git", ["check-ignore", ".env.local"], { encoding: "utf8" }).trim();
if (!ignoredEnvironmentFiles) errors.push(".env.local must remain ignored.");

const credentialPattern = /(AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{20,}|sbp_[0-9A-Za-z_-]{20,}|eyJ[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,})/;
const publicSecretPattern = /NEXT_PUBLIC_[A-Z0-9_]*(SECRET|SERVICE_ROLE|ENCRYPTION|PRIVATE|API_KEY|TOKEN)/;
for (const file of workingFiles) {
  if (!fs.existsSync(file)) continue;
  if (/\.(?:png|jpe?g|webp|gif|ico|pdf|woff2?)$/i.test(file)) continue;
  const content = fs.readFileSync(file, "utf8");
  if (credentialPattern.test(content)) errors.push(`Potential credential literal found in: ${file}`);
  if (!file.endsWith(".md") && publicSecretPattern.test(content)) errors.push(`Sensitive server configuration is named with NEXT_PUBLIC_: ${file}`);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log("Secret-safety checks passed.");
}
