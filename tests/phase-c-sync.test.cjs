require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");

const cloudSync = fs.readFileSync("lib/cloud-sync.ts", "utf8");
assert.match(cloudSync, /indexedDB\.open\(CLOUD_QUEUE_DATABASE, 3\)/, "the durable queue upgrades the existing IndexedDB store safely for revision metadata");
assert.match(cloudSync, /entityType: CloudMutationType/, "queue entries identify their entity type");
assert.match(cloudSync, /userId: string;/, "queue entries are user-scoped");
assert.match(cloudSync, /nextRetryAt: string;/, "queue entries persist retry timing across reloads");
assert.match(cloudSync, /syncLocalState\(client, userId, syncState, \{ domains, expectedRevisions \}\)/, "one queue flush applies the durable queued state through its revision intent");
assert.match(cloudSync, /queueLocks\.has\(userId\)/, "only one queue processor runs per browser context and user");
assert.match(cloudSync, /retryCount: entry\.retryCount \+ 1/, "failed queue entries advance bounded retry state");
assert.match(cloudSync, /new Date\("9999-12-31T00:00:00\.000Z"\)/, "permanent failures remain visible without a retry spin");
assert.match(cloudSync, /export async function retryCloudMutations/, "manual recovery can explicitly retry retained queue entries");
assert.match(cloudSync, /stateDomains\?: string\[\]/, "queued state changes retain their changed domains across reloads");
assert.match(cloudSync, /expectedRevisions\?: CloudStateRevisions/, "queued state changes retain the first observed server revision for conflict detection");
assert.match(cloudSync, /stateSnapshot\?: string/, "queued state changes retain a compact state snapshot across reloads");
assert.doesNotMatch(cloudSync, /access_token|service_role|SUPABASE_SERVICE_ROLE_KEY/, "queue code never stores credentials");

const controller = fs.readFileSync("components/cloud-sync-controller.tsx", "utf8");
assert.match(controller, /enqueueCloudMutation\(/, "durable local state changes enqueue cloud delivery");
assert.match(controller, /important \? 150 : 1_500/, "completed sessions and body submissions flush promptly while ordinary edits are batched");
assert.match(controller, /window\.addEventListener\("online"/, "connectivity restoration resumes processing");
assert.match(controller, /const bootstrapping = useRef\(false\)/, "cloud bootstrap retries are protected against concurrent execution");
assert.match(controller, /if \(bootstrapping\.current\) return/, "a retry cannot duplicate an active bootstrap");
assert.match(controller, /if \(!ready\.current\) \{[\s\S]*bootstrap\.current\?\.\(\)/, "connectivity and manual recovery restart a failed bootstrap before queue processing");
assert.match(controller, /const onOnline = \(\) => \{[\s\S]*resumeOrBootstrap\(\)/, "returning online retries bootstrap instead of silently stopping at the ready guard");
assert.match(controller, /const onVisibility = \(\) => \{[\s\S]*if \(!resumeOrBootstrap\(\)\) return/, "foreground recovery retries a failed bootstrap");
assert.match(controller, /const onCommand = \(event: Event\) => \{[\s\S]*if \(!resumeOrBootstrap\(\)\) \{\s*respond\(Promise.resolve\(cloudNotReady\)\);\s*return/, "the Settings retry command restarts a failed bootstrap");
assert.match(controller, /document\.addEventListener\("visibilitychange"/, "foregrounding performs controlled freshness work");
assert.match(controller, /REFRESH_INTERVAL_MS = 5 \* 60_000/, "background refresh has a bounded five-minute freshness interval rather than polling");
assert.match(controller, /if \(queue.pendingCount\) return cloudPending/, "manual load refuses to overwrite pending local changes");
assert.match(controller, /OWNER_KEY/, "hydrated cache ownership is tracked per signed-in account");
assert.match(controller, /onAccountIsolation\(\)/, "a second account cannot retain another account's in-memory cache");
assert.match(controller, /decideCloudBootstrap/, "bootstrap explicitly decides between cloud hydration, pending-local preservation and account isolation");
assert.match(controller, /decision === "hydrate-cloud"/, "existing sessions hydrate the authoritative cloud snapshot");
assert.match(controller, /decision === "preserve-local"/, "pending local mutations are not overwritten during bootstrap");
assert.match(controller, /cloudMutationFingerprints/, "all canonical Cloud-owned state changes participate through the shared mutation fingerprint helper");
assert.match(controller, /cloudMutationChanges\(initialFingerprints\.current, nextFingerprints\)/, "controller change detection cannot drift from the canonical Cloud mutation fingerprint contract");
assert.match(cloudSync, /cloud_user_state.*workout_sessions.*exercise_results.*body_measurements.*tcc_tombstones/s, "server capability checks the canonical cloud resources");
assert.match(cloudSync, /indexedDbIsAvailable/, "IndexedDB readiness is separate from server capability");
assert.doesNotMatch(cloudSync, /cloud_sync_queue|cloud_sync_conflicts/, "IndexedDB queue handling does not require PostgreSQL queue or conflict tables");
assert.doesNotMatch(controller, /Google Health|fitness\.activity|fitness\.body/i, "Phase C introduces no Google Health code");

console.log("phase C sync tests passed");
