import { NextRequest, NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { requireAdmin } from "../../../lib/session";

export async function POST(request: NextRequest) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  if (!env.DB) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  await env.DB.batch([
    env.DB.prepare("DELETE FROM videos"),
    env.DB.prepare("DELETE FROM referrals"),
    env.DB.prepare("DELETE FROM contributors"),
  ]);
  return NextResponse.json({ ok: true });
}
