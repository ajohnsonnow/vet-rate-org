import { describe, it, expect, vi, afterEach } from "vitest";
import {
  FEEDBACK_EMAIL,
  MAILTO_MAX_CHARS,
  buildMailto,
  buildCopyText,
  copyTextToClipboard,
  toPlainEmailText,
} from "./feedbackEmail";

const parse = (href) => {
  const url = new URL(href);
  return {
    to: decodeURIComponent(url.pathname),
    subject: url.searchParams.get("subject"),
    body: url.searchParams.get("body"),
  };
};

afterEach(() => {
  vi.restoreAllMocks();
  delete navigator.clipboard;
});

describe("buildMailto", () => {
  it("addresses the public contact address and encodes subject and body", () => {
    const { href, cut } = buildMailto(
      "Idea & more? 100%",
      "Line one\nLine two with ümlaut and emoji 💡 & = ? #",
    );
    expect(cut).toBe(false);
    expect(href.startsWith(`mailto:${FEEDBACK_EMAIL}?subject=`)).toBe(true);
    expect(href).not.toMatch(/\s/);
    expect(href.match(/&/g)).toHaveLength(1);
    const parts = parse(href);
    expect(parts.to).toBe(FEEDBACK_EMAIL);
    expect(parts.subject).toBe("Idea & more? 100%");
    expect(parts.body).toBe(
      "Line one\r\nLine two with ümlaut and emoji 💡 & = ? #",
    );
  });

  it("keeps a long body under the limit and marks where it was cut", () => {
    const body = `${"First part of a long message. ".repeat(10)}\n${"x".repeat(8000)}END`;
    const { href, cut } = buildMailto("Subject", body);
    expect(cut).toBe(true);
    expect(href.length).toBeLessThanOrEqual(MAILTO_MAX_CHARS);
    const parts = parse(href);
    expect(parts.body.startsWith("First part of a long message.")).toBe(true);
    expect(parts.body).toMatch(/cut short/i);
    expect(parts.body).not.toContain("END");
  });

  it("never splits an emoji when it cuts", () => {
    const { href } = buildMailto("S", "💡".repeat(3000));
    expect(() => decodeURIComponent(href)).not.toThrow();
  });
});

describe("buildCopyText", () => {
  it("holds the address, subject and the whole body", () => {
    const body = "y".repeat(5000);
    const text = buildCopyText("My subject", body);
    expect(text).toContain(FEEDBACK_EMAIL);
    expect(text).toContain("My subject");
    expect(text.endsWith(body)).toBe(true);
  });
});

describe("copyTextToClipboard", () => {
  it("resolves true when the clipboard accepts the text", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    await expect(copyTextToClipboard("hello")).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("hello");
  });

  it("resolves false when there is no clipboard and no copy command", async () => {
    await expect(copyTextToClipboard("hello")).resolves.toBe(false);
  });

  it("resolves false when the copy command reports failure", async () => {
    document.execCommand = vi.fn().mockReturnValue(false);
    await expect(copyTextToClipboard("hello")).resolves.toBe(false);
    delete document.execCommand;
  });
});

describe("toPlainEmailText", () => {
  it("turns box-drawing rules and emoji into short plain text", () => {
    const fancy = [
      "╔══════════╗",
      "║   🐛 REPORT   ║",
      "╚══════════╝",
      "─".repeat(60),
      "📋 SUMMARY",
      "Severity: 🔴 Critical",
    ].join("\n");
    const plain = toPlainEmailText(fancy);
    expect(plain).toBe(
      [
        "----------",
        "REPORT",
        "----------",
        "----------",
        "SUMMARY",
        "Severity: Critical",
      ].join("\n"),
    );
  });
});
