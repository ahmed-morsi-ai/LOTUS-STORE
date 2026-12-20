import { NextResponse } from "next/server";
import { requireAdminRole } from "@/lib/auth/admin";
import { waitlistRowSchema } from "@/modules/admin/operations-contract";
import { escapeCsvFormula } from "@/modules/shipping/bosta/client";

const pageSize = 1000;

function csvCell(value: string) {
  const safe = escapeCsvFormula(value);
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const localeValue = url.searchParams.get("locale");
  if (localeValue !== "ar" && localeValue !== "en") {
    return NextResponse.json({ error: "Invalid locale" }, { status: 400 });
  }
  const access = await requireAdminRole(["owner", "support"], localeValue);
  if (access.status === "not_configured") {
    return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  }

  const rows: string[] = [
    ["email", "locale", "consented_at", "created_at"].map(csvCell).join(","),
  ];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await access.supabase
      .from("waitlist_subscribers")
      .select("id, email, locale, consented_at, created_at")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) {
      console.error("Waitlist CSV export failed", error);
      return NextResponse.json({ error: "Unable to export waitlist" }, { status: 503 });
    }
    const parsed = waitlistRowSchema.array().safeParse(data);
    if (!parsed.success) {
      console.error("Waitlist CSV returned invalid records", parsed.error);
      return NextResponse.json({ error: "Unable to export waitlist" }, { status: 503 });
    }
    for (const row of parsed.data) {
      rows.push([row.email, row.locale, row.consented_at, row.created_at].map(csvCell).join(","));
    }
    if (parsed.data.length < pageSize) break;
  }
  return new Response(`\uFEFF${rows.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="lotus-waitlist.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
