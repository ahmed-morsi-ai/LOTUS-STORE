import "server-only";

import { z } from "zod";

export type BostaDeliveryInput = {
  orderNumber: string;
  receiverName: string;
  receiverPhone: string;
  city: string;
  zoneId?: string;
  districtId?: string;
  address: string;
  packageType: "SMALL" | "MEDIUM" | "LARGE" | "Light Bulky" | "Heavy Bulky";
  packageDescription: string;
  itemsCount: number;
  codPiasters: bigint;
  allowToOpenPackage: boolean;
  deliveryImages: string[];
};

export function isBostaDemoMode() {
  return process.env.BOSTA_DEMO_MODE === "true" || !process.env.BOSTA_API_KEY;
}

export function validateBostaDelivery(input: BostaDeliveryInput) {
  if (input.codPiasters > BigInt("3000000")) throw new Error("Bosta COD limit is 30,000 EGP");
  if (input.allowToOpenPackage && (input.deliveryImages.length < 1 || input.deliveryImages.length > 10)) {
    throw new Error("Opening-package delivery requires 1 to 10 external product image URLs");
  }
  for (const url of input.deliveryImages) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("invalid");
    } catch {
      throw new Error("deliveryImages must contain valid external HTTP(S) URLs");
    }
  }
  return true;
}

export function mapBostaState(code: number, type?: string) {
  const normalizedType = type?.toUpperCase();
  const labels: Record<number, string> = {
    10: "In preparation", 11: "Ready for pickup", 20: "Picked up", 21: "In transit",
    22: "Received at hub", 23: "Rejected", 24: "Cancelled", 25: "Available",
    30: "In transit", 40: "At delivery hub", 41: normalizedType && ["CRP", "RTO", "EXCHANGE"].includes(normalizedType) ? "Out for return" : "Out for delivery",
    45: "Delivered", 46: "Returned to business", 47: "Exception / NDR", 48: "Terminated",
    49: "Canceled", 60: "Rescheduled", 100: "Lost", 101: "Damaged", 102: "Waiting",
    103: "Awaiting action", 104: "On hold", 105: "On hold",
  };
  return { code: String(code), label: labels[code] ?? `Bosta state ${code}` };
}

export function escapeCsvFormula(value: string) {
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

export async function createBostaDelivery(input: BostaDeliveryInput) {
  validateBostaDelivery(input);
  if (isBostaDemoMode()) {
    return {
      ok: true as const,
      demo: true,
      deliveryId: `DEMO-${input.orderNumber}`,
      trackingNumber: `LOTUS-DEMO-${input.orderNumber}`,
    };
  }
  const apiKey = process.env.BOSTA_API_KEY;
  if (!apiKey) throw new Error("Bosta API key is not configured");
  const baseUrl = (process.env.BOSTA_BASE_URL || "https://app.bosta.co/api/v2").replace(/\/$/, "");
  const pickupLocationId = process.env.BOSTA_PICKUP_LOCATION_ID;
  if (!pickupLocationId) throw new Error("Bosta pickup location is not configured");
  const codEg = Number(input.codPiasters / BigInt("100"));
  const response = await fetch(`${baseUrl}/deliveries?apiVersion=1`, {
    method: "POST",
    headers: { Authorization: apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      type: 10,
      specs: {
        packageType: input.packageType,
        packageDetails: { itemsCount: input.itemsCount, description: input.packageDescription },
      },
      cod: codEg,
      dropOffAddress: {
        firstLine: input.address,
        city: { name: input.city, id: input.city || undefined },
        ...(input.zoneId ? { zone: { id: input.zoneId } } : {}),
        ...(input.districtId ? { district: { id: input.districtId } } : {}),
      },
      receiver: { firstName: input.receiverName, phone: input.receiverPhone },
      businessLocationId: pickupLocationId,
      businessReference: input.orderNumber,
      ...(input.allowToOpenPackage ? { deliveryImages: input.deliveryImages.map((url) => ({ name: "ALLOW_TO_OPEN_THE_PACKAGE", url })) } : {}),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Bosta create failed (${response.status}): ${text.slice(0, 500)}`);
  }
  const data = await response.json();
  const parsed = z.object({ _id: z.string(), trackingNumber: z.string().optional() }).safeParse(data);
  if (!parsed.success) throw new Error("Bosta returned an invalid delivery response");
  return { ok: true as const, demo: false, deliveryId: parsed.data._id, trackingNumber: parsed.data.trackingNumber ?? parsed.data._id };
}

export async function terminateBostaDelivery(deliveryId: string) {
  if (isBostaDemoMode()) return { ok: true as const, demo: true };
  const apiKey = process.env.BOSTA_API_KEY;
  if (!apiKey) throw new Error("Bosta API key is not configured");
  const baseUrl = (process.env.BOSTA_BASE_URL || "https://app.bosta.co/api/v2").replace(/\/$/, "");
  const response = await fetch(`${baseUrl}/deliveries/business/${encodeURIComponent(deliveryId)}/terminate`, {
    method: "DELETE",
    headers: { Authorization: apiKey },
    signal: AbortSignal.timeout(15000),
  });
  if ([401, 403].includes(response.status)) throw new Error("Bosta requires Full Access scope to terminate deliveries");
  if (!response.ok) throw new Error(`Bosta terminate failed (${response.status})`);
  return { ok: true as const, demo: false };
}
