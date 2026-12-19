import { NextResponse } from "next/server";
import { serviceQuery } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Public widget config. No auth — gated by the opaque `public_key`.
 * Returns only the fields the browser widget needs to render; never the
 * org id, the employee id, or anything useful for pivoting into other data.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params;
  const rows = await serviceQuery<{
    welcome_message: string;
    accent_color: string;
    enabled: boolean;
    employee_name: string;
    employee_avatar_url: string | null;
  }>(
    `select w.welcome_message, w.accent_color, w.enabled,
            e.name as employee_name, e.avatar_url as employee_avatar_url
       from widgets w
       join ai_employees e on e.id = w.employee_id
      where w.public_key = $1`,
    [key],
  );
  const w = rows[0];
  if (!w || !w.enabled) return NextResponse.json({ error: "unavailable" }, { status: 404 });

  const res = NextResponse.json({
    welcome_message: w.welcome_message,
    accent_color: w.accent_color,
    name: w.employee_name,
    avatar_url: w.employee_avatar_url,
  });
  res.headers.set("access-control-allow-origin", "*");
  res.headers.set("cache-control", "no-store");
  return res;
}
