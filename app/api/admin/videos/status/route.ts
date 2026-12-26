import { NextRequest, NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { requireAdmin } from "../../../../lib/session";
import { approveVideo, rejectVideo } from "../../../../lib/ledger";

export async function POST(request: NextRequest) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { id, status } = await request.json().catch(() => ({})) as { id?: number; status?: string };
  if (!env.DB || typeof id !== "number" || !Number.isSafeInteger(id) || (status !== "Onaylandı" && status !== "Reddedildi")) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const video = await env.DB.prepare("SELECT google_sub as userId FROM videos WHERE id = ?").bind(id).first<{ userId: string }>();
  if (!video) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (status === "Onaylandı") await approveVideo(env.DB, id, video.userId);
  else await rejectVideo(env.DB, id, video.userId);
  return NextResponse.json({ ok: true });
}
