import { afterEach, describe, expect, it, vi } from "vitest";
import { parseEgpToPiasters, parsePiasters, formatPiastersAsEgp } from "../../src/modules/admin/money";
import { publicHttpUrlSchema, safeCmsHrefSchema } from "../../src/lib/validation/urls";
import { escapeCsvFormula, isBostaDemoMode, mapBostaState, validateBostaDelivery, verifyBostaWebhookAuthorization } from "../../src/modules/shipping/bosta/client";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("integer piaster money", () => {
  it("parses whole piaster values without losing bigint precision", () => {
    expect(parsePiasters("9007199254740993")).toBe(BigInt("9007199254740993"));
    expect(parsePiasters("-1")).toBeNull();
    expect(parsePiasters("1.5")).toBeNull();
    expect(parsePiasters("9223372036854775808")).toBeNull();
  });
  it("parses decimal EGP exactly", () => {
    expect(parseEgpToPiasters("123.45")).toBe(BigInt("12345"));
    expect(formatPiastersAsEgp(BigInt("12345"))).toBe("123.45");
  });
  it("rejects negative, decimal overflow, and malformed values", () => {
    expect(parseEgpToPiasters("-1")).toBeNull();
    expect(parseEgpToPiasters("1.001")).toBeNull();
    expect(parseEgpToPiasters("1e2")).toBeNull();
  });
});

describe("safe URLs", () => {
  it("rejects unsafe and protocol-relative CMS links", () => {
    expect(safeCmsHrefSchema.safeParse("javascript:alert(1)").success).toBe(false);
    expect(safeCmsHrefSchema.safeParse("data:text/html,test").success).toBe(false);
    expect(safeCmsHrefSchema.safeParse("vbscript:x").success).toBe(false);
    expect(safeCmsHrefSchema.safeParse("//evil.example/path").success).toBe(false);
    expect(publicHttpUrlSchema.safeParse("https://example.com/image.jpg").success).toBe(true);
  });
});

describe("Bosta contracts", () => {
  it("requires external delivery images when opening is allowed", () => {
    expect(() => validateBostaDelivery({
      orderNumber: "LOT-ABCDEF123456",
      receiverName: "Test",
      receiverPhone: "01000000000",
      cityId: "city-1",
      cityName: "Cairo",
      zoneId: "zone-1",
      zoneName: "Downtown",
      address: "Test",
      packageType: "SMALL",
      packageDescription: "1 item",
      itemsCount: 1,
      codPiasters: BigInt("10000"),
      allowToOpenPackage: true,
      deliveryImages: [],
    })).toThrow();
  });
  it("enforces the 30,000 EGP COD limit", () => {
    expect(() => validateBostaDelivery({
      orderNumber: "LOT-ABCDEF123456",
      receiverName: "Test",
      receiverPhone: "01000000000",
      cityId: "city-1",
      cityName: "Cairo",
      zoneId: "zone-1",
      zoneName: "Downtown",
      address: "Test",
      packageType: "SMALL",
      packageDescription: "1 item",
      itemsCount: 1,
      codPiasters: BigInt("3000001"),
      allowToOpenPackage: false,
      deliveryImages: [],
    })).toThrow();
  });
  it("maps state 41 contextually", () => {
    expect(mapBostaState(41, "SEND").label).toBe("Out for delivery");
    expect(mapBostaState(41, "RTO").label).toBe("Out for return");
    expect(mapBostaState(41, "CRP").label).toBe("Out for return");
    expect(mapBostaState(41, "EXCHANGE").label).toBe("Out for return");
  });
  it("maps all supported Bosta lifecycle state codes", () => {
    for (const code of [10, 11, 20, 21, 22, 23, 24, 25, 30, 40, 41, 45, 46, 47, 48, 49, 60, 100, 101, 102, 103, 104, 105]) {
      expect(mapBostaState(code).code).toBe(String(code));
      expect(mapBostaState(code).label).not.toContain("Bosta state");
    }
    expect(mapBostaState(45).label).toBe("Delivered");
    expect(mapBostaState(46).label).toBe("Returned to business");
    expect(mapBostaState(47).label).toBe("Exception or non-delivery");
    expect(mapBostaState(100).label).toBe("Lost");
    expect(mapBostaState(101).label).toBe("Damaged");
  });
  it("escapes CSV formula prefixes", () => {
    expect(escapeCsvFormula("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escapeCsvFormula("+cmd")).toBe("'+cmd");
    expect(escapeCsvFormula("-1+2")).toBe("'-1+2");
    expect(escapeCsvFormula("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(escapeCsvFormula("\t=1")).toBe("'\t=1");
    expect(escapeCsvFormula("\r=1")).toBe("'\r=1");
    expect(escapeCsvFormula("LOTUS")).toBe("LOTUS");
  });
  it("requires valid external image URLs and caps opening-package COD", () => {
    const validInput = {
      orderNumber: "LOT-ABCDEF123456",
      receiverName: "Test",
      receiverPhone: "01000000000",
      cityId: "city-1",
      cityName: "Cairo",
      zoneId: "zone-1",
      zoneName: "Downtown",
      address: "Test",
      packageType: "SMALL" as const,
      packageDescription: "1 item",
      itemsCount: 1,
      codPiasters: BigInt("3000000"),
      allowToOpenPackage: true,
      deliveryImages: ["https://example.com/item.jpg"],
    };
    expect(() => validateBostaDelivery(validInput)).not.toThrow();
    expect(() => validateBostaDelivery({
      ...validInput,
      deliveryImages: ["http://127.0.0.1/item.jpg"],
    })).toThrow();
    expect(() => validateBostaDelivery({
      ...validInput,
      codPiasters: BigInt("3000001"),
    })).toThrow();
  });
  it("compares webhook authorization in constant time and falls back to demo without a key", () => {
    expect(verifyBostaWebhookAuthorization("secret", "secret")).toBe(true);
    expect(verifyBostaWebhookAuthorization("wrong", "secret")).toBe(false);
    expect(verifyBostaWebhookAuthorization(null, "secret")).toBe(false);
    vi.stubEnv("BOSTA_API_KEY", "");
    vi.stubEnv("BOSTA_DEMO_MODE", "false");
    expect(isBostaDemoMode()).toBe(true);
    vi.stubEnv("BOSTA_API_KEY", "configured");
    vi.stubEnv("BOSTA_DEMO_MODE", "true");
    expect(isBostaDemoMode()).toBe(true);
  });
});
