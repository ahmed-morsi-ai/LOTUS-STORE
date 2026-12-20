import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { formatPiastersAsEgp } from "@/modules/admin/money";
import { publicHttpUrlSchema } from "@/lib/validation/urls";

export type BostaPackageType =
  | "SMALL"
  | "MEDIUM"
  | "LARGE"
  | "Light Bulky"
  | "Heavy Bulky";

export type BostaDeliveryInput = Readonly<{
  orderNumber: string;
  receiverName: string;
  receiverPhone: string;
  cityId: string;
  cityName: string;
  zoneId: string;
  zoneName: string;
  districtId?: string;
  districtName?: string;
  address: string;
  secondLine?: string;
  buildingNumber?: string;
  floor?: string;
  apartment?: string;
  deliveryNotes?: string;
  packageType: BostaPackageType;
  packageDescription: string;
  itemsCount: number;
  codPiasters: bigint;
  allowToOpenPackage: boolean;
  deliveryImages: string[];
}>;

const bostaBaseUrlSchema = z.string().url().refine(
  (value) => new URL(value).protocol === "https:",
  "Bosta base URL must use HTTPS",
);

const recordSchema = z.record(z.string(), z.unknown());
const bostaIdNameSchema = z.object({
  _id: z.string().optional(),
  id: z.string().optional(),
  name: z.string().optional(),
  nameEn: z.string().optional(),
  nameAr: z.string().optional(),
});

export function isBostaDemoMode() {
  return process.env.BOSTA_DEMO_MODE === "true" || !process.env.BOSTA_API_KEY;
}

function getBostaConfig() {
  const apiKey = process.env.BOSTA_API_KEY;
  const baseUrl = bostaBaseUrlSchema.parse(
    process.env.BOSTA_BASE_URL || "https://app.bosta.co/api/v2",
  ).replace(/\/$/, "");
  if (!apiKey) throw new Error("Bosta API key is not configured");
  return { apiKey, baseUrl };
}

function validateExternalImageUrl(value: string) {
  const parsed = publicHttpUrlSchema.safeParse(value);
  if (!parsed.success) return false;
  const url = new URL(parsed.data);
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host === "::1" ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) return false;
  return true;
}

export function validateBostaDelivery(input: BostaDeliveryInput) {
  if (input.codPiasters < BigInt(0) || input.codPiasters > BigInt("3000000")) {
    throw new Error("Bosta COD must be between 0 and 30,000 EGP");
  }
  if (!Number.isSafeInteger(input.itemsCount) || input.itemsCount < 1) {
    throw new Error("Bosta item count must be a positive safe integer");
  }
  if (input.allowToOpenPackage) {
    if (input.deliveryImages.length < 1 || input.deliveryImages.length > 10) {
      throw new Error("Opening-package delivery requires 1 to 10 external product image URLs");
    }
    if (!input.deliveryImages.every(validateExternalImageUrl)) {
      throw new Error("Opening-package images must be valid external HTTP(S) URLs");
    }
  }
  return true;
}

export function mapBostaState(code: number, type?: string) {
  const normalizedType = type?.trim().toUpperCase();
  const returnTypes = new Set(["CRP", "RTO", "EXCHANGE"]);
  const labels: Record<number, string> = {
    10: "In preparation",
    11: "Ready for pickup",
    20: "Picked up",
    21: "In transit",
    22: "Received at hub",
    23: "Rejected",
    24: "Cancelled",
    25: "Available",
    30: "In transit",
    40: "At delivery hub",
    41: returnTypes.has(normalizedType ?? "") ? "Out for return" : "Out for delivery",
    45: "Delivered",
    46: "Returned to business",
    47: "Exception or non-delivery",
    48: "Terminated",
    49: "Cancelled",
    60: "Rescheduled",
    100: "Lost",
    101: "Damaged",
    102: "Waiting",
    103: "Awaiting action",
    104: "On hold",
    105: "On hold",
  };
  return { code: String(code), label: labels[code] ?? `Bosta state ${code}` };
}

export function escapeCsvFormula(value: string) {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function verifyBostaWebhookAuthorization(
  authorization: string | null,
  secret: string,
) {
  if (authorization === null) return false;
  const expectedDigest = cryptoHash(secret);
  const suppliedDigest = cryptoHash(authorization);
  return timingSafeEqualDigest(suppliedDigest, expectedDigest);
}

function cryptoHash(value: string) {
  return createHash("sha256").update(value).digest();
}

function timingSafeEqualDigest(left: Buffer, right: Buffer) {
  return timingSafeEqual(left, right);
}

async function bostaRequest(path: string, init?: RequestInit) {
  const { apiKey, baseUrl } = getBostaConfig();
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      Authorization: apiKey,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  if (!response.ok) {
    if ([401, 403].includes(response.status)) {
      throw new Error(`Bosta authorization failed (${response.status})`);
    }
    throw new Error(`Bosta request failed (${response.status})`);
  }
  return response;
}

function unwrapBostaData(value: unknown): unknown {
  if (value && typeof value === "object" && "data" in value) {
    return (value as { data: unknown }).data;
  }
  return value;
}

function getList(value: unknown): unknown[] {
  const unwrapped = unwrapBostaData(value);
  if (Array.isArray(unwrapped)) return unwrapped;
  if (unwrapped && typeof unwrapped === "object") {
    for (const key of ["cities", "zones", "districts", "list"]) {
      const candidate = (unwrapped as Record<string, unknown>)[key];
      if (Array.isArray(candidate)) return candidate;
    }
  }
  throw new Error("Bosta returned an invalid list response");
}

function parseIdName(value: unknown) {
  const parsed = bostaIdNameSchema.safeParse(value);
  if (!parsed.success) throw new Error("Bosta returned an invalid area record");
  const id = parsed.data._id ?? parsed.data.id;
  const name = parsed.data.nameEn ?? parsed.data.name ?? parsed.data.nameAr;
  if (!id || !name) throw new Error("Bosta area is missing its identifier or name");
  return { id, name };
}

export async function fetchBostaCities() {
  if (isBostaDemoMode()) return { demo: true as const, items: [] };
  const response = await bostaRequest("/cities");
  const payload: unknown = await response.json();
  return { demo: false as const, items: getList(payload).map(parseIdName) };
}

export async function fetchBostaCityZones(cityId: string) {
  if (isBostaDemoMode()) return { demo: true as const, items: [] };
  const response = await bostaRequest(`/cities/${encodeURIComponent(cityId)}/zones`);
  const payload: unknown = await response.json();
  return {
    demo: false as const,
    items: getList(payload).map((value) => {
      const parsed = parseIdName(value);
      const row = recordSchema.parse(value);
      const districts = row.districts;
      return {
        ...parsed,
        districts: Array.isArray(districts) ? districts.map(parseIdName) : [],
      };
    }),
  };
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
  const pickupLocationId = process.env.BOSTA_PICKUP_LOCATION_ID;
  if (!pickupLocationId) throw new Error("Bosta pickup location is not configured");
  const nameParts = input.receiverName.trim().split(/\s+/);
  const cod = Number(formatPiastersAsEgp(input.codPiasters));
  const response = await bostaRequest("/deliveries?apiVersion=1", {
    method: "POST",
    body: JSON.stringify({
      type: 10,
      specs: {
        packageType: input.packageType,
        packageDetails: {
          itemsCount: input.itemsCount,
          description: input.packageDescription,
        },
      },
      cod,
      dropOffAddress: {
        firstLine: input.address,
        ...(input.secondLine ? { secondLine: input.secondLine } : {}),
        ...(input.buildingNumber ? { buildingNumber: input.buildingNumber } : {}),
        ...(input.floor ? { floor: input.floor } : {}),
        ...(input.apartment ? { apartment: input.apartment } : {}),
        ...(input.deliveryNotes ? { notes: input.deliveryNotes } : {}),
        city: { id: input.cityId, name: input.cityName },
        zone: { id: input.zoneId, name: input.zoneName },
        ...(input.districtId
          ? { district: { id: input.districtId, name: input.districtName } }
          : {}),
      },
      receiver: {
        firstName: nameParts[0] ?? input.receiverName,
        lastName: nameParts.slice(1).join(" "),
        phone: input.receiverPhone,
      },
      businessLocationId: pickupLocationId,
      businessReference: input.orderNumber,
      ...(input.allowToOpenPackage
        ? {
            deliveryImages: input.deliveryImages.map((url) => ({
              name: "ALLOW_TO_OPEN_THE_PACKAGE",
              url,
            })),
          }
        : {}),
    }),
  });
  const data: unknown = await response.json();
  const unwrapped = unwrapBostaData(data);
  const parsed = z.object({
    _id: z.string().optional(),
    id: z.string().optional(),
    trackingNumber: z.string().optional(),
  }).safeParse(unwrapped);
  const deliveryId = parsed.success ? parsed.data._id ?? parsed.data.id : undefined;
  if (!deliveryId) throw new Error("Bosta returned an invalid delivery response");
  return {
    ok: true as const,
    demo: false,
    deliveryId,
    trackingNumber: (parsed.success && parsed.data.trackingNumber) || deliveryId,
  };
}

export async function terminateBostaDelivery(deliveryId: string) {
  if (isBostaDemoMode()) return { ok: true as const, demo: true };
  const response = await bostaRequest(
    `/deliveries/business/${encodeURIComponent(deliveryId)}/terminate`,
    { method: "DELETE" },
  );
  await response.body?.cancel();
  return { ok: true as const, demo: false };
}

export async function findBostaDelivery(businessReference: string) {
  if (isBostaDemoMode()) return null;
  const response = await bostaRequest("/deliveries/search", {
    method: "POST",
    body: JSON.stringify({ businessReference }),
  });
  const payload: unknown = await response.json();
  const first = getList(payload)[0];
  if (!first) return null;
  const row = recordSchema.parse(first);
  const deliveryId = typeof row._id === "string" ? row._id : typeof row.id === "string" ? row.id : null;
  const trackingNumber = typeof row.trackingNumber === "string" ? row.trackingNumber : null;
  return deliveryId ? { deliveryId, trackingNumber } : null;
}

export async function fetchBostaTracking(trackingNumber: string) {
  if (isBostaDemoMode()) return null;
  const response = await bostaRequest(
    `/deliveries/${encodeURIComponent(trackingNumber)}/tracking`,
  );
  const payload: unknown = await response.json();
  const row = recordSchema.parse(unwrapBostaData(payload));
  const stateValue = row.state;
  const state = typeof stateValue === "number"
    ? stateValue
    : typeof stateValue === "string"
      ? Number(stateValue)
      : stateValue && typeof stateValue === "object" && "code" in stateValue
        ? Number((stateValue as { code: unknown }).code)
        : Number.NaN;
  if (!Number.isSafeInteger(state)) throw new Error("Bosta tracking response has no state code");
  const timeStamp = typeof row.timeStamp === "string" || typeof row.timeStamp === "number"
    ? String(row.timeStamp)
    : null;
  if (!timeStamp) throw new Error("Bosta tracking response has no event timestamp");
  return {
    deliveryId: typeof row._id === "string" ? row._id : "",
    trackingNumber: typeof row.trackingNumber === "string" ? row.trackingNumber : trackingNumber,
    businessReference: typeof row.businessReference === "string" ? row.businessReference : "",
    state,
    type: typeof row.type === "string" ? row.type : undefined,
    cod: typeof row.cod === "number" || typeof row.cod === "string" ? String(row.cod) : null,
    timeStamp,
    exceptionCode: typeof row.exceptionCode === "string" ? row.exceptionCode : null,
  };
}

export async function fetchBostaAwb(path: string) {
  if (isBostaDemoMode()) throw new Error("AWB is unavailable in Bosta demo mode");
  const response = await bostaRequest(path);
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.toLowerCase().includes("application/pdf")) {
    if (!response.body) throw new Error("Bosta returned an empty AWB document");
    return { body: response.body, contentType: "application/pdf" };
  }
  const payload: unknown = await response.json();
  const record = recordSchema.parse(payload);
  const data = record.data && typeof record.data === "object"
    ? record.data as Record<string, unknown>
    : record;
  const urlValue = data.url ?? data.awbUrl ?? data.awb;
  if (typeof urlValue !== "string" || !validateExternalImageUrl(urlValue)) {
    throw new Error("Bosta did not return a valid AWB document");
  }
  const awbResponse = await fetch(urlValue, {
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  const awbType = awbResponse.headers.get("content-type") ?? "";
  if (!awbResponse.ok || !awbType.toLowerCase().includes("pdf")) {
    throw new Error("Bosta AWB document could not be downloaded");
  }
  return { body: awbResponse.body, contentType: "application/pdf" };
}
