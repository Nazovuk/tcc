const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const migrationsDirectory = path.join(process.cwd(), "supabase", "migrations");
const migrationPattern = /^(\d{14})_([a-z0-9]+(?:_[a-z0-9]+)*)\.sql$/;
const errors = [];

const files = fs.readdirSync(migrationsDirectory).filter((file) => file.endsWith(".sql")).sort();
const timestamps = new Set();
const names = new Set();

for (const file of files) {
  const match = file.match(migrationPattern);
  if (!match) {
    errors.push(`Malformed migration filename: ${file}`);
    continue;
  }

  const [, timestamp, name] = match;
  if (timestamps.has(timestamp)) errors.push(`Duplicate migration timestamp: ${timestamp}`);
  if (names.has(name)) errors.push(`Duplicate migration name: ${name}`);
  timestamps.add(timestamp);
  names.add(name);

  const content = fs.readFileSync(path.join(migrationsDirectory, file), "utf8");
  const references = content.match(/\b\d{14}_[a-z0-9_]+\.sql\b/g) || [];
  for (const reference of references) {
    if (!files.includes(reference)) errors.push(`${file} references missing corrective migration: ${reference}`);
  }
}

const baseRef = process.env.MIGRATION_BASE_REF;
if (baseRef) {
  try {
    const changes = execFileSync("git", ["diff", "--name-status", `${baseRef}...HEAD`, "--", "supabase/migrations"], { encoding: "utf8" })
      .trim()
      .split("\n")
      .filter(Boolean);
    for (const change of changes) {
      const [status, file] = change.split("\t");
      if (status !== "A") errors.push(`Historical migration changes are not allowed: ${change}`);
      if (status === "A" && file && !files.includes(path.basename(file))) errors.push(`Migration added in Git diff is missing locally: ${file}`);
    }
  } catch (error) {
    errors.push(`Could not compare migrations with ${baseRef}: ${error instanceof Error ? error.message : "unknown error"}`);
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`Migration integrity passed for ${files.length} migrations.`);
}
