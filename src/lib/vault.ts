import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

if (typeof window !== "undefined") throw new Error("The credential vault is server-only.");

function vaultKey() {
  const secret = process.env.LOOPHOLE_VAULT_SECRET ?? "";
  const key = Buffer.from(secret, "base64");
  if (key.length !== 32 || key.toString("base64") !== secret) {
    throw new Error("LOOPHOLE_VAULT_SECRET must be a base64-encoded 32-byte key.");
  }
  return key;
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", vaultKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptSecret(ciphertext: string): string {
  const [version, ivPart, tagPart, dataPart, extra] = ciphertext.split(".");
  if (version !== "v1" || !ivPart || !tagPart || dataPart === undefined || extra !== undefined
    || ![ivPart, tagPart, dataPart].every((part) => /^[A-Za-z0-9_-]*$/.test(part))) {
    throw new Error("Invalid vault ciphertext.");
  }
  const iv = Buffer.from(ivPart, "base64url");
  const tag = Buffer.from(tagPart, "base64url");
  if (iv.length !== 12 || tag.length !== 16) throw new Error("Invalid vault ciphertext.");
  const decipher = createDecipheriv("aes-256-gcm", vaultKey(), iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(Buffer.from(dataPart, "base64url")), decipher.final()]).toString("utf8");
}
