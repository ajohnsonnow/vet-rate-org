/**
 * Generate src/data/dkbStats.json: the counts the knowledge base badge shows
 * (entries per source, total entries, full database size), taken from
 * public/data/diamond_knowledge.json.
 *
 * The badge used to download that 8.6 MB file on every first visit only to
 * count its entries. The counts change only when the file does, so they are
 * worked out here instead. src/__tests__/dkbStats.test.js recounts the file
 * and fails when this output is stale.
 *
 * Run during build: npm run generate-dkb-stats
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(root, "public/data/diamond_knowledge.json");
const OUT = join(root, "src/data/dkbStats.json");

/** The same counting KnowledgeBaseStatus.jsx did on the downloaded file. */
export function dkbStats(dkbData) {
  const entries = dkbData.entries || dkbData || [];
  const sources = {};
  for (const item of entries) {
    const source = item.metadata?.source || item.source || "Unknown";
    sources[source] = (sources[source] || 0) + 1;
  }
  return {
    entryCount: entries.length,
    fullDatabaseCount:
      dkbData.full_database_count || dkbData.fullDatabaseCount || 130508,
    sources,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const stats = dkbStats(JSON.parse(readFileSync(SOURCE, "utf8")));
  writeFileSync(OUT, `${JSON.stringify(stats, null, 2)}\n`);
  process.stdout.write(
    `Generated src/data/dkbStats.json: ${stats.entryCount} entries, ${Object.keys(stats.sources).length} sources\n`,
  );
}
