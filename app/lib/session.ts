import { NextRequest, NextResponse } from "next/server";

export type SessionUser = { sub: string; name: string; email: string; picture?: string; exp: number };

const ADMIN_SESSION_MS = 8 * 60 * 60 * 1000;

function toBase64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromBase64Url(value: string) {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return new TextDecoder().decode(Uint8Array.from(atob(padded), (char) => char.charCodeAt(0)));
}

async function hmac(value: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
}

// İki değeri, farkın yerini süreyle belli etmeden karşılaştırır.
async function sameValue(left: string, right: string, secret: string) {
  const [a, b] = await Promise.all([hmac(left, secret), hmac(right, secret)]);
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a[index] ^ b[index];
  return difference === 0;
}

/** Oturum çerezini imzasıyla birlikte doğrular. İmza tutmuyorsa kullanıcı yok sayılır. */
export async function currentUser(request: NextRequest): Promise<SessionUser | null> {
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  const [payload, signature, extra] = request.cookies.get("hk_session")?.value?.split(".") ?? [];
  if (!secret || !payload || !signature || extra !== undefined) return null;
  if (!await sameValue(signature, toBase64Url(await hmac(payload, secret)), secret)) return null;
  try {
    const user = JSON.parse(fromBase64Url(payload)) as Partial<SessionUser>;
    if (!user.sub || !user.name || !user.email || typeof user.exp !== "number" || user.exp < Date.now()) return null;
    return user as SessionUser;
  } catch { return null; }
}

/** Oturum çerezi ayarları. Partitioned: site, mersinmanset.tr sayfasının içinde açıldığında da çalışır. */
export const SESSION_COOKIE = { httpOnly: true, secure: true, sameSite: "none", partitioned: true, path: "/", maxAge: 7 * 24 * 60 * 60 } as const;

export async function createSessionToken(user: Omit<SessionUser, "exp">, secret: string) {
  const payload = toBase64Url(new TextEncoder().encode(JSON.stringify({ ...user, exp: Date.now() + SESSION_COOKIE.maxAge * 1000 })));
  return `${payload}.${toBase64Url(await hmac(payload, secret))}`;
}

/** Google girişinden dönen kullanıcıyı mersinmanset.tr içindeki siteye taşıyan, kısa ömürlü ve tek kullanımlık anahtar. */
export async function createHandoffToken(user: Omit<SessionUser, "exp">, secret: string) {
  const payload = toBase64Url(new TextEncoder().encode(JSON.stringify({ ...user, id: crypto.randomUUID(), exp: Date.now() + 2 * 60 * 1000 })));
  return `${payload}.${toBase64Url(await hmac(`handoff:${payload}`, secret))}`;
}

export async function readHandoffToken(token: unknown, secret: string) {
  if (typeof token !== "string") return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  if (!await sameValue(signature, toBase64Url(await hmac(`handoff:${payload}`, secret)), secret)) return null;
  const { id, exp, ...user } = JSON.parse(fromBase64Url(payload)) as SessionUser & { id: string };
  return exp > Date.now() ? { id, exp, user } : null;
}

/** Şifre yalnızca sunucu ayarından gelir. Ayar yoksa yönetim girişi kapalı kalır. */
export async function createAdminToken(password: unknown) {
  const secret = process.env.ADMIN_PASSWORD;
  if (!secret || typeof password !== "string" || !await sameValue(password, secret, secret)) return null;
  const expires = String(Date.now() + ADMIN_SESSION_MS);
  return `${expires}.${toBase64Url(await hmac(`admin:${expires}`, secret))}`;
}

export async function requireAdmin(request: NextRequest) {
  const secret = process.env.ADMIN_PASSWORD;
  const [expires, signature] = request.cookies.get("hk_admin")?.value?.split(".") ?? [];
  const valid = !!secret && !!expires && !!signature && Number(expires) > Date.now()
    && await sameValue(signature, toBase64Url(await hmac(`admin:${expires}`, secret)), secret);
  return valid ? null : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
