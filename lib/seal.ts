import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

// Encrypts the passwords kept for signing in to the owner's other sites
// (AES-256-GCM, with a key per site derived from TASKS_SESSION_SECRET).

function key(purpose: string): Buffer {
  return createHash("sha256").update(`${purpose}:${process.env.TASKS_SESSION_SECRET ?? ""}`).digest();
}

export function seal(purpose: string, text: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(purpose), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}

export function unseal(purpose: string, sealed: string): string | null {
  try {
    const [iv, tag, body] = sealed.split(".").map((p) => Buffer.from(p, "base64"));
    const d = createDecipheriv("aes-256-gcm", key(purpose), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
