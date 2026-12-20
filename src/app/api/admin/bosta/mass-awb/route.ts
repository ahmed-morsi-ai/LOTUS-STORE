import { NextResponse } from "next/server";
import { requireAdminRole } from "@/lib/auth/admin";
import { fetchBostaAwb, isBostaDemoMode } from "@/modules/shipping/bosta/client";

export async function GET(request: Request) {
  const access = await requireAdminRole(["owner", "fulfillment_operator"], "en");
  if (access.status === "not_configured") {
    return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  }
  const trackingNumbers = new URL(request.url).searchParams
    .get("trackingNumbers")
    ?.split(",")
    .map((value) => value.trim()) ?? [];
  if (
    trackingNumbers.length < 1 ||
    trackingNumbers.length > 100 ||
    trackingNumbers.some((value) => !/^[A-Za-z0-9_-]{1,160}$/.test(value))
  ) {
    return NextResponse.json({ error: "Invalid tracking numbers" }, { status: 400 });
  }
  if (isBostaDemoMode()) {
    return NextResponse.json({ error: "AWB is unavailable in demo mode" }, { status: 409 });
  }
  const query = new URLSearchParams({ trackingNumbers: trackingNumbers.join(",") });
  try {
    const awb = await fetchBostaAwb(`/deliveries/mass-awb?${query.toString()}`);
    return new Response(awb.body, {
      headers: {
        "Content-Type": awb.contentType,
        "Content-Disposition": 'attachment; filename="bosta-mass-awb.pdf"',
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Bosta mass AWB retrieval failed", error);
    return NextResponse.json({ error: "Unable to retrieve AWB" }, { status: 502 });
  }
}
