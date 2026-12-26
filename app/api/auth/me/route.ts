import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "../../../lib/session";

export async function GET(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ name: user.name, picture: user.picture });
}
