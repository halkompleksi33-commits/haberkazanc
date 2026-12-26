import { NextRequest, NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { currentUser } from "../../lib/session";
import { PAYOUT_AMOUNT } from "../../lib/ledger";

export async function POST(request: NextRequest) {
  const user = await currentUser(request);
  const { fullName, iban } = await request.json().catch(() => ({})) as { fullName?: string; iban?: string };
  const name = fullName?.trim();
  const normalizedIban = iban?.replaceAll(" ", "").toUpperCase();
  if (!user || !env.DB) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!name || name.length < 3 || name.length > 120) return NextResponse.json({ error: "Ad soyad bilgisi gerekli." }, { status: 400 });
  if (!normalizedIban || !/^TR\d{24}$/.test(normalizedIban)) return NextResponse.json({ error: "Geçerli bir Türkiye IBAN'ı gir." }, { status: 400 });

  await env.DB.prepare("CREATE TABLE IF NOT EXISTS payout_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, google_sub TEXT NOT NULL, full_name TEXT NOT NULL, iban TEXT NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'İnceleniyor', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  const contributor = await env.DB.prepare("SELECT balance FROM contributors WHERE google_sub = ?").bind(user.sub).first<{ balance: number }>();
  if (!contributor || contributor.balance < PAYOUT_AMOUNT) return NextResponse.json({ error: "Ödeme talebi için bakiyen en az 250 TL olmalı." }, { status: 400 });
  const created = await env.DB.prepare("INSERT INTO payout_requests (google_sub, full_name, iban, amount) SELECT ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM payout_requests WHERE google_sub = ? AND status = 'İnceleniyor')").bind(user.sub, name, normalizedIban, PAYOUT_AMOUNT, user.sub).run();
  if (!created.meta.changes) return NextResponse.json({ error: "İncelenmekte olan bir ödeme talebin var." }, { status: 409 });
  return NextResponse.json({ ok: true, amount: PAYOUT_AMOUNT });
}