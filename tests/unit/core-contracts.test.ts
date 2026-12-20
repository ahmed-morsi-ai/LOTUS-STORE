import { describe, expect, it } from "vitest";
import { parseEgpToPiasters, formatPiastersAsEgp } from "../../src/modules/admin/money";
import { publicHttpUrlSchema, safeCmsHrefSchema } from "../../src/lib/validation/urls";
import { escapeCsvFormula, mapBostaState, validateBostaDelivery } from "../../src/modules/shipping/bosta/client";

describe("integer piaster money", () => {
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
      city: "Cairo",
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
      city: "Cairo",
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
  });
  it("escapes CSV formula prefixes", () => {
    expect(escapeCsvFormula("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escapeCsvFormula("LOTUS")).toBe("LOTUS");
  });
});
