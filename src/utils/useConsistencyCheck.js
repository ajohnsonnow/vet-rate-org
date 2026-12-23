/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Unauthorized copying, use, or distribution is strictly prohibited.
 * See src/COPYRIGHT.js for full license terms.
 *
 * The Consistency Engine - Data Auditor Hook
 * Automatically detects contradictions across all stored veteran data
 */

import { useState, useEffect } from "react";
import { readVeteranProfileQuiet, getMyRatings } from "./veteranProfile";

const about = (statement) =>
  statement.condition ? ` about ${statement.condition}` : "";

// Consistency Rules - Each rule checks for specific types of contradictions
const CONSISTENCY_RULES = [
  {
    id: "frequency_mismatch",
    name: "Frequency Contradiction",
    severity: "high",
    check: (data) => {
      const contradictions = [];

      // Check if claimed frequency matches actual logged frequency
      if (data.statements && data.symptomLogs) {
        Object.values(data.statements).forEach((statement) => {
          const statementLower = statement.content?.toLowerCase() || "";

          // Look for frequency claims in statement
          if (
            statementLower.includes("daily") ||
            statementLower.includes("constant") ||
            statementLower.includes("weekly") ||
            statementLower.includes("monthly")
          ) {
            const frequencyInStatement = extractFrequency(statementLower);

            if (frequencyInStatement && data.symptomLogs) {
              // Compare with actual log frequency
              const loggedFrequency = calculateLoggedFrequency(
                data.symptomLogs,
                statement.condition,
              );

              if (isFrequencyMismatch(frequencyInStatement, loggedFrequency)) {
                contradictions.push({
                  type: "frequency",
                  location1: "Personal Statement",
                  location2: "Symptom Logger",
                  issue: `Your statement${about(statement)} says "${frequencyInStatement}", and your symptom logs show "${loggedFrequency}".`,
                  severity: "high",
                  fix: "Check that both describe what actually happens, then correct the one that is wrong.",
                });
              }
            }
          }
        });
      }

      return contradictions;
    },
  },
  {
    id: "severity_mismatch",
    name: "Severity Contradiction",
    severity: "high",
    check: (data) => {
      const contradictions = [];

      // Check if disability rating does not match claimed severity
      if (data.statements && data.ratings) {
        Object.values(data.statements).forEach((statement) => {
          const statementLower = statement.content?.toLowerCase() || "";

          // Check for severity claims
          if (
            statementLower.includes("completely unable") ||
            statementLower.includes("cannot work")
          ) {
            const rating = data.ratings[statement.condition];
            if (rating && rating < 70) {
              contradictions.push({
                type: "severity",
                location1: "Personal Statement",
                location2: "Rating Selection",
                issue: `Your statement${about(statement)} says you are unable to work, and your saved rating for it is ${rating}%.`,
                severity: "high",
                fix: "Check that the statement describes what actually happens. If it does, ask a VSO whether the rating still fits.",
              });
            }
          }
        });
      }

      return contradictions;
    },
  },
  {
    id: "body_part_mismatch",
    name: "Body Part Contradiction",
    severity: "critical",
    check: (data) => {
      const contradictions = [];

      // Check for inconsistent body part references (left vs right)
      if (data.statements) {
        Object.values(data.statements).forEach((statement) => {
          const content = statement.content || "";
          const lateralityInStatement = extractLaterality(content);

          if (lateralityInStatement.hasConflict) {
            contradictions.push({
              type: "body_part",
              location1: "Personal Statement",
              location2: "Personal Statement",
              issue: `Your statement${about(statement)} mentions both left and right. Check which one you mean.`,
              severity: "critical",
              fix: "If only one side is affected, name that side each time. If both are, say both.",
            });
          }
        });
      }

      // Check across forms
      if (data.forms && data.statements) {
        Object.values(data.forms).forEach((form) => {
          if (form.condition) {
            const matchingStatement = Object.values(data.statements).find(
              (s) => s.condition === form.condition,
            );

            if (matchingStatement) {
              const formLaterality = extractLaterality(form.condition);
              const stmtLaterality = extractLaterality(
                matchingStatement.content,
              );

              if (
                formLaterality.side &&
                stmtLaterality.side &&
                formLaterality.side !== stmtLaterality.side
              ) {
                contradictions.push({
                  type: "body_part",
                  location1: "VA Form",
                  location2: "Personal Statement",
                  issue: `Your saved form says "${formLaterality.side}" and your statement${about(matchingStatement)} says "${stmtLaterality.side}".`,
                  severity: "critical",
                  fix: "Check which side is affected, then correct the one that is wrong.",
                });
              }
            }
          }
        });
      }

      return contradictions;
    },
  },
  {
    id: "timeline_mismatch",
    name: "Timeline Contradiction",
    severity: "medium",
    check: (data) => {
      const contradictions = [];

      // Check if onset dates conflict
      if (data.profile && data.statements) {
        const serviceEnd = new Date(data.profile.serviceEndDate);

        Object.values(data.statements).forEach((statement) => {
          const content = statement.content?.toLowerCase() || "";

          // Look for timeline claims
          if (
            content.includes("since service") ||
            content.includes("during deployment")
          ) {
            // Check if symptom logs exist before service end date
            if (data.symptomLogs) {
              const logsForCondition = data.symptomLogs.filter(
                (log) => log.condition === statement.condition,
              );

              const logsBeforeService = logsForCondition.filter(
                (log) => new Date(log.date) < serviceEnd,
              );

              if (
                logsBeforeService.length > 0 &&
                !content.includes("pre-existing")
              ) {
                contradictions.push({
                  type: "timeline",
                  location1: "Personal Statement",
                  location2: "Symptom Logger",
                  issue: `Your statement${about(statement)} says this goes back to your service, and your symptom log has entries dated before your service ended.`,
                  severity: "medium",
                  fix: "Check that your statement says when you first noticed symptoms. If you had the condition before service, ask a VSO how to describe that.",
                });
              }
            }
          }
        });
      }

      return contradictions;
    },
  },
  {
    id: "activity_mismatch",
    name: "Activity Contradiction",
    severity: "critical",
    check: (data) => {
      const contradictions = [];

      // Check if claimed inabilities conflict with logged activities
      if (data.statements && data.symptomLogs) {
        Object.values(data.statements).forEach((statement) => {
          const inabilities = extractInabilities(statement.content);

          if (inabilities.length > 0 && data.symptomLogs) {
            const logsForCondition = data.symptomLogs.filter(
              (log) => log.condition === statement.condition,
            );

            logsForCondition.forEach((log) => {
              const activities = extractActivities(log.notes);

              inabilities.forEach((inability) => {
                const contradictoryActivity = findContradictoryActivity(
                  inability,
                  activities,
                );

                if (contradictoryActivity) {
                  contradictions.push({
                    type: "activity",
                    location1: "Personal Statement",
                    location2: "Symptom Logger",
                    issue: `Your statement${about(statement)} says you cannot ${inability}, and a symptom log note mentions "${contradictoryActivity}".`,
                    severity: "critical",
                    fix: "Check that both describe what actually happens. If you can do it sometimes, or only with pain, say so.",
                  });
                }
              });
            });
          }
        });
      }

      return contradictions;
    },
  },
];

// Helper Functions
function extractFrequency(text) {
  if (text.includes("daily") || text.includes("every day")) return "daily";
  if (text.includes("constant") || text.includes("always")) return "constant";
  if (text.includes("weekly") || text.includes("few times a week"))
    return "weekly";
  if (text.includes("monthly") || text.includes("occasionally"))
    return "monthly";
  return null;
}

function calculateLoggedFrequency(logs, condition) {
  const relevantLogs = logs.filter((log) => log.condition === condition);
  if (relevantLogs.length === 0) return "never";

  // Calculate average days between logs
  const sortedLogs = relevantLogs.sort(
    (a, b) => new Date(a.date) - new Date(b.date),
  );
  if (sortedLogs.length < 2) return "insufficient data";

  const totalDays =
    (new Date(sortedLogs[sortedLogs.length - 1].date) -
      new Date(sortedLogs[0].date)) /
    (1000 * 60 * 60 * 24);
  const avgDaysBetween = totalDays / (sortedLogs.length - 1);

  if (avgDaysBetween <= 1.5) return "daily";
  if (avgDaysBetween <= 7) return "weekly";
  if (avgDaysBetween <= 30) return "monthly";
  return "rarely";
}

function isFrequencyMismatch(claimed, actual) {
  const severityMap = {
    constant: 5,
    daily: 4,
    weekly: 3,
    monthly: 2,
    rarely: 1,
    never: 0,
  };
  const claimedLevel = severityMap[claimed] || 0;
  const actualLevel = severityMap[actual] || 0;

  // Mismatch if claimed frequency is 2+ levels higher than actual
  return claimedLevel - actualLevel >= 2;
}

function extractLaterality(text) {
  const leftMentions = (text.match(/\bleft\b/gi) || []).length;
  const rightMentions = (text.match(/\bright\b/gi) || []).length;

  let side;
  if (leftMentions > rightMentions) {
    side = "left";
  } else if (rightMentions > leftMentions) {
    side = "right";
  } else {
    side = null;
  }

  return {
    left: leftMentions,
    right: rightMentions,
    hasConflict: leftMentions > 0 && rightMentions > 0,
    side,
  };
}

function extractInabilities(text) {
  const inabilities = [];
  const patterns = [
    /cannot (lift|walk|stand|sit|bend|kneel|climb)/gi,
    /unable to (lift|walk|stand|sit|bend|kneel|climb)/gi,
    /can'?t (lift|walk|stand|sit|bend|kneel|climb)/gi,
  ];

  patterns.forEach((pattern) => {
    const matches = text.matchAll(pattern);
    for (const match of matches) {
      inabilities.push(match[1].toLowerCase());
    }
  });

  return [...new Set(inabilities)];
}

function extractActivities(text) {
  const activities = [];
  const patterns = [
    /went to (gym|work|store|church)/gi,
    /(lifted|walked|ran|climbed|exercised)/gi,
    /(hiking|biking|swimming|jogging)/gi,
  ];

  patterns.forEach((pattern) => {
    const matches = text.matchAll(pattern);
    for (const match of matches) {
      activities.push(match[0].toLowerCase());
    }
  });

  return activities;
}

function isContradictoryActivity(inability, activity) {
  const contradictions = {
    lift: ["lifted", "gym", "exercised"],
    walk: ["walked", "hiking", "store", "church"],
    stand: ["work", "store", "church"],
    climb: ["climbed", "hiking"],
    bend: ["gym", "exercised"],
    kneel: ["gym", "church"],
  };

  const contradictoryTerms = contradictions[inability] || [];
  return contradictoryTerms.some((term) => activity.includes(term));
}

function findContradictoryActivity(inability, activities) {
  return activities.find((activity) =>
    isContradictoryActivity(inability, activity),
  );
}

const isRecord = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// The rules read `content`. A statement without it has not been checked.
const canCheck = (statement) =>
  isRecord(statement) &&
  typeof statement.content === "string" &&
  statement.content.trim() !== "";

// The literal string "undefined" is what setItem(key, undefined) leaves.
function readStored(key, fallback) {
  const raw = localStorage.getItem(key);
  return raw && raw !== "undefined" ? JSON.parse(raw) : fallback;
}

// Throws when a store cannot be parsed. `damaged` marks a part that can only
// be skipped, so the rules that do not need it still run.
function readConsistencyData() {
  // An unreadable profile is reported by the app already; nothing to log here.
  const profile = readVeteranProfileQuiet();
  const statements = readStored("vet_rate_statements", {});
  if (!isRecord(statements)) throw new TypeError("Statements are not a map");
  // getMyRatings answers [] for a damaged list, so check the raw value too.
  const storedRatings = readStored("vet_rate_my_ratings", []);
  const entries = Object.entries(statements);
  const readable = entries.filter(([, statement]) => canCheck(statement));
  const isUnreadableProfile = profile.status === "unreadable";
  return {
    saved: entries.length,
    unchecked: entries.length - readable.length,
    damaged:
      entries.length > 0 &&
      (isUnreadableProfile || !Array.isArray(storedRatings)),
    data: {
      profile: isUnreadableProfile ? null : profile.profile,
      statements: Object.fromEntries(readable),
      forms: readStored("vet_rate_saved_forms", []),
      // Rules expect a {conditionName: percent} map; My Ratings stores an array
      ratings: Object.fromEntries(
        getMyRatings()
          .filter((r) => r?.name)
          .map((r) => [r.name, r.rating]),
      ),
      symptomLogs: readStored("vetrate_symptom_logs", []),
    },
  };
}

const NOT_RUN = { contradictions: [], saved: 0, unchecked: 0, failed: false };

// A parser's message can quote the stored text, so only the kind of error is
// logged: the console goes into bug reports.
function checkSavedData() {
  try {
    const { data, saved, unchecked, damaged } = readConsistencyData();
    const contradictions = [];
    let failed = damaged;
    CONSISTENCY_RULES.forEach((rule) => {
      try {
        contradictions.push(...rule.check(data));
      } catch (error) {
        failed = true;
        console.error(`Error in rule ${rule.id}:`, error.name);
      }
    });
    return { contradictions, saved, unchecked, failed };
  } catch (error) {
    console.error("Consistency check error:", error.name);
    return { ...NOT_RUN, failed: true };
  }
}

// Main Hook
export default function useConsistencyCheck() {
  const [result, setResult] = useState(NOT_RUN);
  const [isChecking, setIsChecking] = useState(false);
  const [lastCheck, setLastCheck] = useState(null);
  const { contradictions } = result;

  const runCheck = () => {
    setIsChecking(true);
    setResult(checkSavedData());
    setLastCheck(new Date());
    setIsChecking(false);
  };

  // Auto-check on mount and every 30 seconds
  useEffect(() => {
    runCheck();
    const interval = setInterval(runCheck, 30000);
    return () => clearInterval(interval);
  }, []);

  // Count by severity
  const criticalCount = contradictions.filter(
    (c) => c.severity === "critical",
  ).length;
  const highCount = contradictions.filter((c) => c.severity === "high").length;
  const mediumCount = contradictions.filter(
    (c) => c.severity === "medium",
  ).length;
  const totalCount = contradictions.length;

  return {
    contradictions,
    isChecking,
    lastCheck,
    coverage: result,
    refresh: runCheck,
    criticalCount,
    highCount,
    mediumCount,
    totalCount,
  };
}

// Health Status Helper
export function getHealthStatus(contradictions, { saved, unchecked, failed }) {
  const criticalCount = contradictions.filter(
    (c) => c.severity === "critical",
  ).length;
  const highCount = contradictions.filter((c) => c.severity === "high").length;

  if (criticalCount > 0) {
    return {
      color: "red",
      icon: "⚠️",
      message: "Please check",
    };
  }

  if (highCount > 0) {
    return {
      color: "orange",
      icon: "⚠️",
      message: "Issues Found",
    };
  }

  if (contradictions.length > 0) {
    return {
      color: "yellow",
      icon: "⚡",
      message: "Minor Issues",
    };
  }

  if (failed || unchecked > 0) {
    return {
      color: "gray",
      icon: "ℹ️",
      message: "Couldn't check",
    };
  }

  if (saved === 0) {
    return {
      color: "gray",
      icon: "ℹ️",
      message: "Not checked",
    };
  }

  return {
    color: "green",
    icon: "✓",
    message: "No issues found",
  };
}
