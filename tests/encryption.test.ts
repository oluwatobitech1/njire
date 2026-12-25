import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const key = (id: string) => `${id}:${randomBytes(32).toString("base64")}`;
const scope = { workspaceId: "ws-1", purpose: "bank_account" } as const;

/** Reloads the module so it reads the current ENCRYPTION_KEYS. */
async function load(keys: string) {
  vi.resetModules();
  vi.stubEnv("ENCRYPTION_KEYS", keys);
  return import("@/lib/encryption");
}

describe("encryption", () => {
  let k1: string;
  beforeEach(() => {
    k1 = key("k1");
  });

  it("round-trips and never repeats its output", async () => {
    const { encrypt, decrypt } = await load(k1);
    const a = encrypt("0123456789 · Ọlá Stores", scope);
    expect(a).not.toContain("0123456789");
    expect(a).not.toBe(encrypt("0123456789 · Ọlá Stores", scope));
    expect(decrypt(a, scope)).toBe("0123456789 · Ọlá Stores");
  });

  it("fails if the value is altered, or moved to another business or purpose", async () => {
    const { encrypt, decrypt } = await load(k1);
    const value = encrypt("secret", scope);
    const parts = value.split(".");
    parts[4] = Buffer.from("tamper").toString("base64url");
    expect(() => decrypt(parts.join("."), scope)).toThrow("Cannot decrypt");
    expect(() => decrypt(value, { ...scope, workspaceId: "ws-2" })).toThrow("Cannot decrypt");
    expect(() => decrypt(value, { ...scope, purpose: "channel_token" })).toThrow("Cannot decrypt");
  });

  it("still reads old values after the key is rotated", async () => {
    const old = (await load(k1)).encrypt("secret", scope);
    const { encrypt, decrypt } = await load(`${key("k2")},${k1}`);
    expect(decrypt(old, scope)).toBe("secret");
    expect(encrypt("new", scope)).toMatch(/^v1\.k2\./);
  });

  it("refuses weak keys", async () => {
    const { encrypt } = await load("k1:c2hvcnQ=");
    expect(() => encrypt("secret", scope)).toThrow("32-byte");
  });
});
