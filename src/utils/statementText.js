const text = (value) =>
  typeof value === "string" && value.trim() !== "" ? value : "";

/**
 * The words of a saved personal statement. Nexus Builder saves `statement`; the
 * demo data saves three named parts; `content` covers anything older.
 */
export function statementText(saved) {
  if (typeof saved !== "object" || saved === null) return "";
  const parts = [
    saved.inServiceEvent,
    saved.currentDiagnosis,
    saved.nexusStatement,
  ];
  return (
    text(saved.statement) ||
    parts.map(text).filter(Boolean).join("\n\n") ||
    text(saved.content)
  );
}
