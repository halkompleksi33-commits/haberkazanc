import { NextRequest, NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { createSessionToken, readHandoffToken, SESSION_COOKIE } from "../../../lib/session";

export async function POST(request: NextRequest) {
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  if (!secret || !env.DB) return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  const { token } = await request.json().catch(() => ({})) as { token?: string };
  const handoff = await readHandoffToken(token, secret);
  if (!handoff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await env.DB.prepare("CREATE TABLE IF NOT EXISTS login_handoffs (id TEXT PRIMARY KEY, expires INTEGER NOT NULL)").run();
  await env.DB.prepare("DELETE FROM login_handoffs WHERE expires < ?").bind(Date.now()).run();
  const used = await env.DB.prepare("INSERT OR IGNORE INTO login_handoffs (id, expires) VALUES (?, ?)").bind(handoff.id, handoff.exp).run();
  if (!used.meta.changes) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const response = NextResponse.json({ ok: true });
  response.cookies.set("hk_session", await createSessionToken(handoff.user, secret), SESSION_COOKIE);
  return response;
}
