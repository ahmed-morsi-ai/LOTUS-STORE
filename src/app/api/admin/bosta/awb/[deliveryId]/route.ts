import { NextResponse } from "next/server";
import { requireAdminRole } from "@/lib/auth/admin";
import { fetchBostaAwb, isBostaDemoMode } from "@/modules/shipping/bosta/client";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ deliveryId: string }> },
) {
  const access = await requireAdminRole(["owner", "fulfillment_operator"], "en");
  if (access.status === "not_configured") {
    return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  }
  const { deliveryId } = await params;
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(deliveryId)) {
    return NextResponse.json({ error: "Invalid delivery ID" }, { status: 400 });
  }
  if (isBostaDemoMode()) {
    return NextResponse.json({ error: "AWB is unavailable in demo mode" }, { status: 409 });
  }
  try {
    const awb = await fetchBostaAwb(`/deliveries/awb/${encodeURIComponent(deliveryId)}`);
    return new Response(awb.body, {
      headers: {
        "Content-Type": awb.contentType,
        "Content-Disposition": 'attachment; filename="bosta-awb.pdf"',
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Bosta single AWB retrieval failed", error);
    return NextResponse.json({ error: "Unable to retrieve AWB" }, { status: 502 });
  }
}
