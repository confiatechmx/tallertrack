import crypto from "crypto";

const PREFIX = "enc:v1:";

function getEncryptionKey(): Buffer {
  const raw = process.env.INTEGRATION_SECRETS_ENCRYPTION_KEY?.trim();
  if (!raw) {
    throw new Error(
      "INTEGRATION_SECRETS_ENCRYPTION_KEY no está configurada en el servidor. Operación bloqueada (fail-closed)."
    );
  }
  // Acepta 64 hex chars (32 bytes) o base64 de 32 bytes; si es passphrase >= 32 chars, deriva 32 bytes con SHA-256
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }
  const b64 = Buffer.from(raw, "base64");
  if (b64.length === 32 && b64.toString("base64") === raw) {
    return b64;
  }
  if (raw.length < 32) {
    throw new Error("INTEGRATION_SECRETS_ENCRYPTION_KEY debe tener al menos 32 caracteres.");
  }
  return crypto.createHash("sha256").update(raw, "utf8").digest();
}

/**
 * Cifra un secreto usando AES-256-GCM con IV aleatorio de 12 bytes y authTag de 16 bytes.
 * Formato: `enc:v1:<iv_b64>:<tag_b64>:<ciphertext_b64>`
 */
export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

/**
 * Descifra un secreto previamente cifrado con `encryptSecret`.
 * Fail-closed si el formato no es válido o si la etiqueta de autenticación no coincide.
 */
export function decryptSecret(stored: string): string {
  if (!stored) return "";
  if (!stored.startsWith(PREFIX)) {
    throw new Error("Formato de secreto inválido o no cifrado en bóveda.");
  }
  const parts = stored.slice(PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw new Error("Payload cifrado corrupto en bóveda.");
  }
  const [ivB64, tagB64, ctB64] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const ct = Buffer.from(ctB64, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

function getQrSigningSecret(): string | null {
  return (
    process.env.CFDI_QR_SIGNING_SECRET?.trim() ||
    process.env.INTEGRATION_SECRETS_ENCRYPTION_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    null
  );
}

/**
 * Genera una firma HMAC-SHA256 truncada (32 hex chars) para autorizar enlaces QR de autofactura/descarga CFDI.
 */
export function signCfdiQrToken(ordenId: string, folio: string | number): string {
  const secret = getQrSigningSecret();
  if (!secret) {
    throw new Error("No hay secreto de firma disponible para CFDI QR.");
  }
  return crypto
    .createHmac("sha256", secret)
    .update(`${ordenId}:${String(folio).trim()}`)
    .digest("hex")
    .slice(0, 32);
}

/**
 * Verifica una firma HMAC-SHA256 con comparación timing-safe.
 */
export function verifyCfdiQrToken(
  ordenId: string,
  folio: string | number,
  providedSig: string | null | undefined
): boolean {
  if (!providedSig) return false;
  const secret = getQrSigningSecret();
  if (!secret) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${ordenId}:${String(folio).trim()}`)
    .digest("hex")
    .slice(0, 32);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(providedSig.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
