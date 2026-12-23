/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * CHANGELOG GENERATOR
 *
 * What's New shows the release notes in src/data/changelog.json.
 */

import { APP_VERSION } from "./version";

/**
 * Parse the README.md file and extract features organized by section
 * @param {string} readmeContent - The raw README.md content
 * @returns {Array} - Array of changelog items
 */
export function parseReadmeForChangelog(readmeContent) {
  const changelog = [];

  // Feature patterns to extract from README
  const sectionPatterns = [
    {
      regex: /###\s*🔍[-\s]*Core Intelligence Tools([\s\S]*?)(?=###|\n##|$)/i,
      type: "feature",
      category: "Core Intelligence",
    },
    {
      regex:
        /###\s*💰[-\s]*Rating & Benefits Calculators([\s\S]*?)(?=###|\n##|$)/i,
      type: "feature",
      category: "Calculators",
    },
    {
      regex:
        /###\s*🔍[-\s]*Discovery & Research Tools([\s\S]*?)(?=###|\n##|$)/i,
      type: "feature",
      category: "Discovery",
    },
    {
      regex: /###\s*📝[-\s]*Evidence Building Suite([\s\S]*?)(?=###|\n##|$)/i,
      type: "feature",
      category: "Evidence Building",
    },
    {
      regex: /###\s*🎯[-\s]*Quality Control Tools([\s\S]*?)(?=###|\n##|$)/i,
      type: "improvement",
      category: "Quality Control",
    },
    {
      regex: /###\s*⚡[-\s]*Advanced Strategy Tools([\s\S]*?)(?=###|\n##|$)/i,
      type: "feature",
      category: "Strategy",
    },
    {
      regex: /###\s*🤝[-\s]*Support & Resources([\s\S]*?)(?=###|\n##|$)/i,
      type: "feature",
      category: "Support",
    },
    {
      regex: /###\s*Privacy & Security([\s\S]*?)(?=###|\n##|$)/i,
      type: "security",
      category: "Security",
    },
  ];

  // Extract features from each section
  sectionPatterns.forEach(({ regex, type, category }) => {
    const match = regex.exec(readmeContent);
    if (match) {
      const sectionContent = match[1];

      // Extract bullet points with ** bold titles **
      const featureRegex =
        /-\s{0,10}\*\*([^*]{1,200})\*\*[:\s]{0,10}(.{1,2000}?)(?=\n-|\n\n|$)/g;
      let featureMatch;

      while ((featureMatch = featureRegex.exec(sectionContent)) !== null) {
        const title = featureMatch[1].trim();
        const description = featureMatch[2]
          .trim()
          .replaceAll("**", "") // Remove remaining bold markers
          .replace(/\s+/g, " "); // Normalize whitespace

        // Check for NEW tag
        const isNew = title.includes("🆕") || description.includes("🆕");

        changelog.push({
          type: isNew ? "feature" : type,
          title: title.replaceAll("🆕", "").trim(),
          description: description.replaceAll("🆕", "").trim(),
          category,
          isNew,
        });
      }
    }
  });

  return changelog;
}

/**
 * Get highlighted features for What's New modal
 * Prioritizes new features and important updates
 * @param {Array} allChangelog - Full changelog array
 * @param {number} limit - Maximum items to show
 * @returns {Array} - Curated changelog items
 */
export function getHighlightedChangelog(allChangelog, limit = 10) {
  // Prioritize NEW features first
  const newFeatures = allChangelog.filter((item) => item.isNew);
  const otherFeatures = allChangelog.filter((item) => !item.isNew);

  // Sort others by type priority: security > feature > improvement
  const typePriority = { security: 0, feature: 1, improvement: 2, change: 3 };
  otherFeatures.sort(
    (a, b) => (typePriority[a.type] || 3) - (typePriority[b.type] || 3),
  );

  // Combine and limit
  return [...newFeatures, ...otherFeatures].slice(0, limit);
}

/**
 * The release notes for the running version, with their date. changelog.json
 * is too large for the first screen, so it is loaded when they are first
 * shown.
 */
export async function generateWhatsNewChangelog() {
  const { default: data } = await import("../data/changelog.json");
  const release = data.updates.find((u) => u.version === APP_VERSION);
  return {
    version: APP_VERSION,
    date: release?.date ?? null,
    changelog: release?.changelog ?? [],
  };
}

/**
 * Check if user should see What's New modal
 * @param {string} lastSeenVersion - Version last seen by user
 * @returns {boolean} - True if should show modal
 */
export function shouldShowWhatsNew(lastSeenVersion) {
  if (!lastSeenVersion) return true;
  return lastSeenVersion !== APP_VERSION;
}

export default {
  parseReadmeForChangelog,
  getHighlightedChangelog,
  generateWhatsNewChangelog,
  shouldShowWhatsNew,
};
