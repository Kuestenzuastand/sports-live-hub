const COOKIE_NAME = "slh_auth";
const SESSION_TTL_SEC = 90 * 24 * 60 * 60; // 90 Tage eingeloggt bleiben
const SIGNING_CONTEXT = "sports-live-hub-private-gate-v1";

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    "raw",
    enc.encode(`${SIGNING_CONTEXT}:${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

/**
 * Konstantzeit-Vergleich für Passwörter über HMAC-SHA256-Verify (kein Timing-Leak).
 */
export async function verifyPasswordConstantTime(
  submitted: string,
  expected: string,
): Promise<boolean> {
  if (!expected) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(`${SIGNING_CONTEXT}:pw-compare`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  const expectedMac = await crypto.subtle.sign("HMAC", key, enc.encode(expected));
  return crypto.subtle.verify("HMAC", key, expectedMac, enc.encode(submitted));
}

export async function createSessionToken(
  passwordSecret: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<string> {
  const key = await importHmacKey(passwordSecret);
  const payload = String(nowSec);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return `${payload}.${toHex(sig)}`;
}

export async function verifySessionToken(
  token: string | null | undefined,
  passwordSecret: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!token || !passwordSecret) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [tsStr, sigHex] = parts;
  if (!/^\d+$/.test(tsStr)) return false;
  const issuedSec = Number(tsStr);
  if (!Number.isFinite(issuedSec)) return false;
  if (nowSec - issuedSec > SESSION_TTL_SEC || issuedSec > nowSec + 300) {
    return false;
  }

  const sigBytes = fromHex(sigHex);
  if (!sigBytes) return false;

  const key = await importHmacKey(passwordSecret);
  return crypto.subtle.verify("HMAC", key, sigBytes, new TextEncoder().encode(tsStr));
}

export function extractCookieValue(cookieHeader: string | null, name = COOKIE_NAME): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function buildAuthCookieHeader(token: string, isHttps: boolean): string {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${SESSION_TTL_SEC}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (isHttps) parts.push("Secure");
  return parts.join("; ");
}

export function buildClearAuthCookieHeader(isHttps: boolean): string {
  const parts = [
    `${COOKIE_NAME}=`,
    "Path=/",
    "Max-Age=0",
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (isHttps) parts.push("Secure");
  return parts.join("; ");
}

export function isLocalDevHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname.endsWith(".local")
  );
}

export function renderPrivateLoginPage(opts: {
  errorMessage?: string;
  misconfigured?: boolean;
}): Response {
  const errorHtml = opts.errorMessage
    ? `<div class="err" role="alert">${opts.errorMessage}</div>`
    : "";

  const bodyHtml = opts.misconfigured
    ? `<div class="err">Privater Zugang ist noch nicht aktiviert: Bitte das Secret <code>ACCESS_PASSWORD</code> in Cloudflare Workers setzen.</div>`
    : `<form method="POST" action="/_auth/login" class="form">
        <label for="pw" class="label">Zugangspasswort</label>
        <input
          id="pw"
          name="password"
          type="password"
          required
          autofocus
          autocomplete="current-password"
          placeholder="Passwort eingeben…"
          class="input"
        />
        ${errorHtml}
        <button type="submit" class="btn">Einloggen</button>
      </form>
      <p class="hint">Du bleibst auf diesem Gerät 90 Tage eingeloggt.</p>`;

  const html = `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>Privater Zugang · Sports Live Hub</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100dvh;
      display: grid;
      place-items: center;
      padding: 1.25rem;
      background: radial-gradient(circle at top, #121a29 0%, #07090e 65%);
      color: #f1f5f9;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .card {
      width: 100%;
      max-width: 390px;
      padding: 1.75rem 1.5rem;
      border-radius: 14px;
      background: rgba(16, 20, 29, 0.94);
      border: 1px solid rgba(148, 163, 184, 0.18);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      font-size: 0.7rem;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #38bdf8;
      background: rgba(56, 189, 248, 0.1);
      border: 1px solid rgba(56, 189, 248, 0.3);
      padding: 0.22rem 0.55rem;
      border-radius: 999px;
      margin-bottom: 0.9rem;
    }
    h1 {
      margin: 0;
      font-size: 1.38rem;
      font-weight: 800;
      letter-spacing: -0.01em;
    }
    .sub {
      margin: 0.4rem 0 1.25rem;
      font-size: 0.86rem;
      line-height: 1.45;
      color: #94a3b8;
    }
    .form { display: flex; flex-direction: column; gap: 0.65rem; }
    .label {
      font-size: 0.72rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.07em;
      color: #94a3b8;
    }
    .input {
      width: 100%;
      padding: 0.72rem 0.85rem;
      border-radius: 9px;
      border: 1px solid rgba(148, 163, 184, 0.26);
      background: #0a0d14;
      color: #f8fafc;
      font-size: 0.95rem;
      outline: none;
    }
    .input:focus { border-color: #00d4ff; box-shadow: 0 0 0 3px rgba(0, 212, 255, 0.16); }
    .btn {
      margin-top: 0.25rem;
      width: 100%;
      padding: 0.75rem 1rem;
      border: none;
      border-radius: 9px;
      background: #00d4ff;
      color: #06090f;
      font-weight: 800;
      font-size: 0.92rem;
      cursor: pointer;
    }
    .btn:hover { background: #38e0ff; }
    .err {
      padding: 0.6rem 0.75rem;
      border-radius: 8px;
      font-size: 0.8rem;
      color: #fecdd3;
      background: rgba(244, 63, 94, 0.14);
      border: 1px solid rgba(244, 63, 94, 0.35);
    }
    .hint {
      margin: 0.95rem 0 0;
      font-size: 0.74rem;
      color: #64748b;
      text-align: center;
    }
    code {
      background: rgba(255, 255, 255, 0.08);
      padding: 0.1rem 0.3rem;
      border-radius: 4px;
      font-size: 0.78rem;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="badge">● Privater Kreis</div>
    <h1>Sports Live Hub</h1>
    <p class="sub">Diese Seite ist nur privat für Freunde und Bekannte zugänglich.</p>
    ${bodyHtml}
  </main>
</body>
</html>`;

  return new Response(html, {
    status: opts.errorMessage ? 401 : opts.misconfigured ? 503 : 401,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store, private",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
