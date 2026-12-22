export interface AdminTokenPayload {
  sub: string;
  email: string;
  name: string;
  role: "super_admin" | "admin";
  iat: number;
  exp: number;
}

function getJwtSecretString(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      "JWT_SECRET must be set to a strong secret (at least 16 characters) in environment variables."
    );
  }
  return secret;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function importHmacKey(usage: "sign" | "verify"): Promise<CryptoKey> {
  const secretBytes = new TextEncoder().encode(getJwtSecretString());
  return crypto.subtle.importKey(
    "raw",
    secretBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage]
  );
}

export async function signAdminToken(
  payload: Omit<AdminTokenPayload, "iat" | "exp">
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: AdminTokenPayload = {
    sub: String(payload.sub),
    email: payload.email,
    name: payload.name,
    role: payload.role,
    iat: nowSec,
    exp: nowSec + 60 * 60 * 24, // 24 hours
  };

  const encoder = new TextEncoder();
  const headerB64 = toBase64Url(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payloadB64 = toBase64Url(encoder.encode(JSON.stringify(fullPayload)));
  const signingInput = `${headerB64}.${payloadB64}`;

  const key = await importHmacKey("sign");
  const sigBuffer = await crypto.subtle.sign("HMAC", key, encoder.encode(signingInput));
  const sigB64 = toBase64Url(new Uint8Array(sigBuffer));

  return `${signingInput}.${sigB64}`;
}

export async function verifyAdminToken(token: string): Promise<AdminTokenPayload | null> {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const [headerB64, payloadB64, sigB64] = parts;
    const signingInput = `${headerB64}.${payloadB64}`;

    const key = await importHmacKey("verify");
    const sigBytes = fromBase64Url(sigB64);
    const sigBuf = sigBytes.buffer.slice(
      sigBytes.byteOffset,
      sigBytes.byteOffset + sigBytes.byteLength
    ) as ArrayBuffer;

    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBuf,
      new TextEncoder().encode(signingInput)
    );
    if (!valid) return null;

    const decodedJson = new TextDecoder().decode(fromBase64Url(payloadB64));
    const parsed = JSON.parse(decodedJson) as AdminTokenPayload;

    if (!parsed.sub || typeof parsed.email !== "string") return null;
    if (typeof parsed.exp !== "number" || parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}
