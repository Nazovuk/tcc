const assert = require("node:assert/strict");
const fs = require("node:fs");
require("./register-typescript.cjs");

const credentials = require("../lib/ai-provider-credentials.ts");
const route = fs.readFileSync("app/api/ai-provider/route.ts", "utf8");
const provider = fs.readFileSync("lib/ai-provider.ts", "utf8");
const migration = fs.readFileSync("supabase/migrations/20260802100000_ai_provider_credentials.sql", "utf8");
const registry = fs.readFileSync("lib/ai/model-registry.ts", "utf8");
const promptRegistry = fs.readFileSync("lib/ai/prompts/registry.ts", "utf8");
const promptBuilder = fs.readFileSync("lib/ai/prompts/visual-progress.ts", "utf8");
const provenanceMigration = fs.readFileSync("supabase/migrations/20260802113000_visual_progress_ai_prompt_provenance.sql", "utf8");

process.env.AI_PROVIDER_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
const encrypted = credentials.encryptProviderKey("test-provider-key", "gemini-2.5-flash");
assert.equal(credentials.decryptProviderKey(encrypted), "test-provider-key", "provider credentials round-trip through AES-GCM");
delete process.env.AI_PROVIDER_ENCRYPTION_KEY;
assert.throws(() => credentials.encryptProviderKey("test-provider-key", "gemini-2.5-flash"), /AI_PROVIDER_ENCRYPTION_KEY/, "credential encryption fails closed without the master key");

assert.match(route, /GEMINI_API_KEY|personal/);
assert.match(route, /upsertStoredProviderCredential/);
assert.match(route, /maskProviderKey\(apiKey\)/);
assert.match(provider, /GoogleGenAI/);
assert.match(provider, /inlineData/);
assert.match(provider, /store: false/);
assert.match(registry, /gemini-3\.6-flash/);
assert.match(registry, /gemini-2\.5-flash/);
assert.match(registry, /gemini-3\.5-flash-lite/);
assert.match(registry, /supportsImages: true/);
assert.match(registry, /allowedFeatures: \["visual-progress", "ai-coach"\]/);
assert.match(registry, /recommendedFeatures/);
assert.match(registry, /deprecated/);
assert.match(registry, /visual-progress/);
assert.match(promptRegistry, /promptVersion: 1/);
assert.match(promptBuilder, /VISUAL_PROGRESS_PROMPT_ID/);
assert.match(provenanceMigration, /add column if not exists prompt_id/);
assert.match(provenanceMigration, /prompt_version/);
assert.match(provenanceMigration, /coalesce\(prompt_id, 'legacy'\)/);
assert.match(provenanceMigration, /analysed_views/);
assert.doesNotMatch(fs.readFileSync("docs/AI_COACH.md", "utf8"), /gemini-3\.5-flash-lite` is text-only/);
assert.match(fs.readFileSync("app/api/visual-progress/analyse/route.ts", "utf8"), /prompt_id/);
assert.match(migration, /primary key \(user_id, provider\)/);
assert.match(migration, /enable row level security/);
assert.match(migration, /revoke all privileges on table public\.ai_provider_credentials from anon, authenticated/);

console.log("AI provider configuration and credential safety tests passed");
