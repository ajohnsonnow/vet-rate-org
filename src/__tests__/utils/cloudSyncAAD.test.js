import { afterEach, describe, it, expect } from "vitest";
import {
  encryptData,
  decryptData,
  selectWriteKey,
  passphraseProblem,
  restoreKeyCandidates,
  LEGACY_DEFAULT_KEY,
} from "../../utils/cloudSync";

async function deriveLegacyAesGcmKey(password, salt, iterations) {
  const enc = new TextEncoder();
  const km = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    km,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
}

function concatBytes(...parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

describe("cloudSync - VS3 magic + AAD-bound AES-GCM", () => {
  it("encrypts to VS3 envelope and roundtrips", async () => {
    const plaintext = JSON.stringify({ packet: "test", n: 7 });
    const cipher = await encryptData(plaintext, "passphrase");

    const bytes = Uint8Array.from(atob(cipher), (c) => c.charCodeAt(0));
    expect(bytes[0]).toBe(0x56); // 'V'
    expect(bytes[1]).toBe(0x53); // 'S'
    expect(bytes[2]).toBe(0x33); // '3'
    expect(bytes[3]).toBe(0x00); // \0

    const out = await decryptData(cipher, "passphrase");
    expect(out).toBe(plaintext);
  });

  it("wrong passphrase fails", async () => {
    const cipher = await encryptData("hello", "right");
    await expect(decryptData(cipher, "wrong")).rejects.toThrow();
  });

  it("tampered VS3 ciphertext fails the GCM tag check", async () => {
    const cipher = await encryptData("payload", "passphrase");
    const bytes = Uint8Array.from(atob(cipher), (c) => c.charCodeAt(0));
    bytes[bytes.length - 5] ^= 0x40;
    const tampered = btoa(String.fromCharCode(...bytes));
    await expect(decryptData(tampered, "passphrase")).rejects.toThrow();
  });

  it("downgrade attempt: flipping VS3→VS2 magic on a V3 ciphertext fails", async () => {
    const cipher = await encryptData("payload", "passphrase");
    const bytes = Uint8Array.from(atob(cipher), (c) => c.charCodeAt(0));
    bytes[2] = 0x32; // 'V','S','2','\0' - claim V2 envelope (no AAD)
    const downgraded = btoa(String.fromCharCode(...bytes));
    await expect(decryptData(downgraded, "passphrase")).rejects.toThrow();
  });

  it("legacy VS2 envelope still decrypts (regression safety)", async () => {
    // Hand-build a VS2 envelope by encrypting without AAD, prefixing VS2 magic.
    const testPassphrase = "passphrase";
    const plaintext = "legacy data";
    const enc = new TextEncoder();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveLegacyAesGcmKey(testPassphrase, salt, 600_000);
    const ct = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      enc.encode(plaintext),
    );
    const magicV2 = new Uint8Array([0x56, 0x53, 0x32, 0x00]);
    const out = concatBytes(magicV2, salt, iv, new Uint8Array(ct));
    const b64 = btoa(String.fromCharCode(...out));

    const decrypted = await decryptData(b64, testPassphrase);
    expect(decrypted).toBe(plaintext);
  });

  it("legacy V1 envelope (no magic, fixed salt, 100k iters) still decrypts (regression safety)", async () => {
    // Oldest backups: no magic prefix, fixed salt "vet-rate-salt-v1", 100k
    // iterations, no AAD - layout iv[12] || ciphertext. Pins the cloudSync.js
    // V1 fallback path before any refactor near _deriveKey.
    const testPassphrase = "passphrase";
    const plaintext = "ancient backup";
    const enc = new TextEncoder();
    const salt = enc.encode("vet-rate-salt-v1");
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveLegacyAesGcmKey(testPassphrase, salt, 100_000);
    const ct = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      enc.encode(plaintext),
    );
    const out = concatBytes(iv, new Uint8Array(ct));
    const b64 = btoa(String.fromCharCode(...out));

    const decrypted = await decryptData(b64, testPassphrase);
    expect(decrypted).toBe(plaintext);
  });
});

describe("cloudSync - key selection", () => {
  afterEach(() => localStorage.clear());

  it("encrypts with the passphrase only", () => {
    expect(selectWriteKey("a long passphrase")).toBe("a long passphrase");
  });

  it("refuses to encrypt without a usable passphrase, even when signed in", () => {
    for (const passphrase of [null, undefined, "", "short", "         "]) {
      expect(() =>
        selectWriteKey(passphrase, { email: "vet@example.com" }),
      ).toThrow(/passphrase of at least 8/i);
    }
  });

  it.each([
    "password",
    "Password123!",
    "P@ssw0rd",
    "password password",
    "aaaaaaaaaaaa",
    "abababababab",
    "12345678",
    "87654321",
    "qwertyuiop",
    "abcdefgh",
    "1990-01-31",
    "pat@example.com",
    " Pat@Example.com ",
    "vet-rate.org",
  ])("refuses %j, which others could guess", (passphrase) => {
    expect(passphraseProblem(passphrase)).toMatch(/too easy to guess/i);
    expect(() => selectWriteKey(passphrase)).toThrow(/too easy to guess/i);
  });

  it.each([
    "made up words for a test",
    "correct horse battery",
    "my password is a secret one",
    "banana-tractor-9",
    "contraseña de mi abuelo",
    "mật khẩu của tôi dài",
    "열쇠 나무 구름 바다",
  ])("accepts %j", (passphrase) => {
    expect(passphraseProblem(passphrase)).toBeNull();
  });

  it("asks for the same passphrase twice", () => {
    expect(passphraseProblem("a long passphrase", "a long passphrasf")).toMatch(
      /do not match/,
    );
    expect(
      passphraseProblem("a long passphrase", "a long passphrase"),
    ).toBeNull();
  });

  it("tries only the passphrase when one is given", () => {
    expect(restoreKeyCandidates("pp", { email: "vet@example.com" })).toEqual([
      "pp",
    ]);
  });

  it("keeps every key older backups were made with", () => {
    localStorage.setItem("vet_rate_backup_key_google_drive_old.enc.json", "k");
    localStorage.setItem("vet_rate_backup_key_dropbox_other.enc.json", "k");
    expect(restoreKeyCandidates(null, { email: "vet@example.com" })).toEqual([
      "vet@example.com",
      LEGACY_DEFAULT_KEY,
      "old.enc.json",
    ]);
    expect(restoreKeyCandidates(null, null)).toContain(LEGACY_DEFAULT_KEY);
  });
});
