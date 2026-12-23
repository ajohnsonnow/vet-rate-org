/**
 * Generate src/data/conditionStats.json: the condition count and most recent
 * verification date that the first screen shows (the knowledge base badge and
 * the Quick Condition Picker header), taken from src/data/disabilityData.json.
 *
 * The condition data is about 130 kB compressed and loads when search is first
 * used, so the first screen reads these two numbers from here instead.
 * src/__tests__/conditionStats.test.js recounts the data and fails when this
 * output is stale.
 *
 * Run during build: npm run generate-condition-stats
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(root, "src/data/disabilityData.json");
const OUT = join(root, "src/data/conditionStats.json");

/** The conditions as knowledgeQuery.getAllConditions() returns them. */
const conditionsOf = (data) =>
  Array.isArray(data) ? data : data.disabilities || [];

export function conditionStats(data) {
  const conditions = conditionsOf(data);
  const dates = conditions
    .map((d) => d.lastVerifiedDate)
    .filter(Boolean)
    .sort((a, b) => b.localeCompare(a));
  return {
    conditionCount: conditions.length,
    lastVerifiedDate: dates[0] ?? null,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const stats = conditionStats(JSON.parse(readFileSync(SOURCE, "utf8")));
  writeFileSync(OUT, `${JSON.stringify(stats, null, 2)}\n`);
  process.stdout.write(
    `Generated src/data/conditionStats.json: ${stats.conditionCount} conditions, last verified ${stats.lastVerifiedDate}\n`,
  );
}
