export const MAX_POSTGRES_BIGINT = BigInt("9223372036854775807");
export const MAX_VARIANT_PRICE_PIASTERS = BigInt("100000000000000");

export function parsePiasters(value: string): bigint | null {
  const normalized = value.trim();
  if (!/^\d+$/.test(normalized)) {
    return null;
  }

  const piasters = BigInt(normalized);
  return piasters <= MAX_POSTGRES_BIGINT ? piasters : null;
}

export function parseEgpToPiasters(value: string): bigint | null {
  const normalized = value.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const [whole, fraction = ""] = normalized.split(".");
  const piasters =
    BigInt(whole) * BigInt(100) + BigInt((fraction + "00").slice(0, 2));
  return piasters <= MAX_POSTGRES_BIGINT ? piasters : null;
}

export function formatPiastersAsEgp(value: number | string | bigint): string {
  const piasters = BigInt(value);
  const whole = piasters / BigInt(100);
  const fraction = (piasters % BigInt(100)).toString().padStart(2, "0");
  return `${whole}.${fraction}`;
}
