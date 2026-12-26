import { NextRequest, NextResponse } from "next/server";
import { createAdminToken } from "../../../lib/session";

export async function POST(request: NextRequest) {
  const { password } = await request.json().catch(() => ({})) as { password?: string };
  const token = await createAdminToken(password);
  if (!token) return NextResponse.json({ error: "Invalid password" }, { status: 401 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set("hk_admin", token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 8 * 60 * 60 });
  return response;
}
