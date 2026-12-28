import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  encryptSecret,
  decryptSecret,
  signCfdiQrToken,
  verifyCfdiQrToken,
} from "@/lib/server/crypto";

describe("crypto — AES-256-GCM bóveda de secretos y firma HMAC QR CFDI", () => {
  const origKey = process.env.INTEGRATION_SECRETS_ENCRYPTION_KEY;
  const origQrSecret = process.env.CFDI_QR_SIGNING_SECRET;

  beforeEach(() => {
    process.env.INTEGRATION_SECRETS_ENCRYPTION_KEY =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    process.env.CFDI_QR_SIGNING_SECRET = "test-qr-signing-secret-32-chars-min";
  });

  afterEach(() => {
    if (origKey === undefined) delete process.env.INTEGRATION_SECRETS_ENCRYPTION_KEY;
    else process.env.INTEGRATION_SECRETS_ENCRYPTION_KEY = origKey;
    if (origQrSecret === undefined) delete process.env.CFDI_QR_SIGNING_SECRET;
    else process.env.CFDI_QR_SIGNING_SECRET = origQrSecret;
  });

  it("cifra y descifra correctamente con IV aleatorio (no determinista)", () => {
    const plain = "sk_live_facturapi_super_secret_key_123";
    const c1 = encryptSecret(plain);
    const c2 = encryptSecret(plain);

    expect(c1.startsWith("enc:v1:")).toBe(true);
    expect(c1).not.toBe(c2);
    expect(c1).not.toContain(plain);
    expect(decryptSecret(c1)).toBe(plain);
    expect(decryptSecret(c2)).toBe(plain);
  });

  it("falla cerrado (fail-closed) si falta INTEGRATION_SECRETS_ENCRYPTION_KEY", () => {
    delete process.env.INTEGRATION_SECRETS_ENCRYPTION_KEY;
    expect(() => encryptSecret("secret")).toThrow(/INTEGRATION_SECRETS_ENCRYPTION_KEY/);
  });

  it("rechaza payloads en texto plano o alterados (integridad GCM)", () => {
    expect(() => decryptSecret("sk_live_plaintext")).toThrow(/no cifrado/);
    const enc = encryptSecret("mi-token");
    const tampered = enc.slice(0, -2) + (enc.endsWith("AA") ? "BB" : "AA");
    expect(() => decryptSecret(tampered)).toThrow();
  });

  it("firma y verifica tokens HMAC para QR de autofactura", () => {
    const sig = signCfdiQrToken("11111111-2222-3333-4444-555555555555", 1042);
    expect(sig).toHaveLength(32);
    expect(verifyCfdiQrToken("11111111-2222-3333-4444-555555555555", 1042, sig)).toBe(true);
    expect(verifyCfdiQrToken("11111111-2222-3333-4444-555555555555", 1043, sig)).toBe(false);
    expect(verifyCfdiQrToken("11111111-2222-3333-4444-555555555555", 1042, "invalid")).toBe(false);
    expect(verifyCfdiQrToken("11111111-2222-3333-4444-555555555555", 1042, null)).toBe(false);
  });
});
