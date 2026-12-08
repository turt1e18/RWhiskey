import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { isOperator } from "@/server/wiki";

// Called by the admin screen right after a BE write (design G-5). Worst case if abused: caches rebuild sooner.
export async function POST(req: Request) {
  if (!(await isOperator(req.headers.get("cookie")))) return NextResponse.json({ code: "FORBIDDEN" }, { status: 403 });
  revalidateTag("wiki");
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
