import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "./env";

type Purpose = "bank_account" | "channel_token";
type Scope = { workspaceId: string; purpose: Purpose };

function keyring() {
  const keys = env()
    .ENCRYPTION_KEYS.split(",")
    .map((pair) => {
      const [id, encoded = ""] = pair.trim().split(":");
      const key = Buffer.from(encoded, "base64");
      if (!/^[a-z0-9]+$/i.test(id) || key.length !== 32)
        throw new Error("ENCRYPTION_KEYS must hold id:key pairs with 32-byte base64 keys");
      return [id, key] as const;
    });
  return { current: keys[0], byId: new Map(keys) };
}

// The value is tied to one business and purpose, so copying it to another row makes it unreadable.
const context = (scope: Scope) => Buffer.from(`${scope.workspaceId}:${scope.purpose}`);

export function encrypt(plaintext: string, scope: Scope): string {
  const [id, key] = keyring().current;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(context(scope));
  const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return ["v1", id, ...[iv, cipher.getAuthTag(), body].map((part) => part.toString("base64url"))].join(".");
}

export function decrypt(value: string, scope: Scope): string {
  const [version, id, iv, tag, body] = value.split(".");
  const key = keyring().byId.get(id);
  if (version !== "v1" || !key || !iv || !tag || body === undefined) throw new Error("Cannot decrypt value");
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"), { authTagLength: 16 });
    decipher.setAAD(context(scope));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("Cannot decrypt value");
  }
}
