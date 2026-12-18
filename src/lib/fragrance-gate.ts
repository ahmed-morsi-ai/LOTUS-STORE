import "server-only";

type StorefrontDepartment = "fashion" | "fragrance";

export function resolveProductPurchaseGate(
  department: StorefrontDepartment,
  databaseAllowsPurchase: boolean,
) {
  const environmentLocked =
    department === "fragrance" &&
    process.env.HARD_LOCK_FRAGRANCE_SALES === "true";
  const canPurchase = databaseAllowsPurchase && !environmentLocked;

  return {
    canPurchase,
    fragranceLocked: department === "fragrance" && !canPurchase,
  };
}
