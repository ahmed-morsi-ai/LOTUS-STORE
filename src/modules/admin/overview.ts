import "server-only";

import { z } from "zod";
import type {
  AdminRole,
  AdminSupabaseClient,
} from "@/lib/auth/admin";
import { formatPiasters } from "@/modules/cart/formatting";

const orderStatusSchema = z.enum([
  "pending_confirmation",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "returned",
]);

const bigintPiastersSchema = z
  .union([
    z.number().int().safe().nonnegative(),
    z.string().regex(/^\d+$/),
  ])
  .transform(String);

const orderRowSchema = z.object({
  id: z.string().uuid(),
  status: orderStatusSchema,
  total_piasters: bigintPiastersSchema.optional(),
});

const inventoryRowSchema = z.object({
  variant_id: z.string().uuid(),
  on_hand: z.number().int().nonnegative(),
  reserved: z.number().int().nonnegative(),
  product_variants: z.object({
    sku: z.string().min(1),
    products: z.object({
      name_ar: z.string().min(1),
      name_en: z.string().min(1),
    }),
  }),
});

const orderItemCostRowSchema = z.object({
  order_id: z.string().uuid(),
  variant_id: z.string().uuid(),
  quantity: z.number().int().min(1),
});

const inventoryCostRowSchema = z.object({
  variant_id: z.string().uuid(),
  unit_cost_piasters: bigintPiastersSchema,
});

const expenseRowSchema = z.object({
  amount_piasters: bigintPiastersSchema,
});

type OrderStatus = z.infer<typeof orderStatusSchema>;
type OrderRow = z.infer<typeof orderRowSchema>;

type QueryState<T> =
  | Readonly<{ status: "ready"; data: T }>
  | Readonly<{ status: "error" }>;

export type OrderGroup = Readonly<{
  count: number;
  totalPiasters: string | null;
}>;

export type InventoryAlert = Readonly<{
  sku: string;
  nameAr: string;
  nameEn: string;
}>;

export type AdminOverviewData = Readonly<{
  orders: QueryState<Readonly<{
    totalCount: number;
    groups: Readonly<Record<
      "pending" | "inProgress" | "shipped" | "delivered" | "cancelledReturned",
      OrderGroup
    >>;
    deliveryRate: number | null;
    refusalReturnRate: number | null;
  }>> | null;
  inventory: QueryState<readonly InventoryAlert[]> | null;
  waitlist: QueryState<number> | null;
  financial: QueryState<Readonly<{
    deliveredRevenuePiasters: string;
    productCostsPiasters: string | null;
    expensesPiasters: string;
    contributionAfterCostsPiasters: string | null;
    balanceAfterExpensesPiasters: string | null;
    missingItemCount: number;
    missingOrderCount: number;
  }>> | null;
}>;

function logQueryFailure(resource: string, error: unknown) {
  console.error(`Admin overview query failed: ${resource}`, error);
}

function sumGroup(orders: readonly OrderRow[], statuses: readonly OrderStatus[]) {
  const rows = orders.filter((order) => statuses.includes(order.status));
  return {
    count: rows.length,
    total:
      rows.some((order) => order.total_piasters === undefined)
        ? null
        : rows.reduce(
            (total, order) =>
              total + BigInt(order.total_piasters ?? "0"),
            BigInt(0),
          ),
  };
}

function toOrderGroup(group: ReturnType<typeof sumGroup>): OrderGroup {
  return {
    count: group.count,
    totalPiasters: group.total?.toString() ?? null,
  };
}

async function loadOrders(
  supabase: AdminSupabaseClient,
  includeFinancialValues: boolean,
): Promise<QueryState<readonly OrderRow[]>> {
  const orders: OrderRow[] = [];
  const pageSize = 1000;

  for (let start = 0; ; start += pageSize) {
    const query = supabase
      .from("orders")
      .select(
        includeFinancialValues
          ? "id, status, total_piasters"
          : "id, status",
      )
      .order("created_at", { ascending: true });
    const { data, error } = await query.range(
      start,
      start + pageSize - 1,
    );
    if (error) {
      logQueryFailure("orders", error);
      return { status: "error" };
    }

    const parsed = z.array(orderRowSchema).safeParse(data);
    if (!parsed.success) {
      logQueryFailure("orders response validation", parsed.error);
      return { status: "error" };
    }
    orders.push(...parsed.data);
    if (parsed.data.length < pageSize) {
      return { status: "ready", data: orders };
    }
  }
}

async function loadInventory(
  supabase: AdminSupabaseClient,
): Promise<QueryState<readonly InventoryAlert[]>> {
  const rows: z.infer<typeof inventoryRowSchema>[] = [];
  const pageSize = 1000;

  for (let start = 0; ; start += pageSize) {
    const { data, error } = await supabase
      .from("inventory_items")
      .select(
        "variant_id, on_hand, reserved, product_variants!inner(sku, products!inner(name_ar, name_en))",
      )
      .order("variant_id", { ascending: true })
      .range(start, start + pageSize - 1);
    if (error) {
      logQueryFailure("inventory_items", error);
      return { status: "error" };
    }

    const parsed = z.array(inventoryRowSchema).safeParse(data);
    if (!parsed.success) {
      logQueryFailure("inventory_items response validation", parsed.error);
      return { status: "error" };
    }
    rows.push(...parsed.data);
    if (parsed.data.length < pageSize) {
      return {
        status: "ready",
        data: rows
          .filter((row) => row.on_hand - row.reserved === 0)
          .map((row) => ({
            sku: row.product_variants.sku,
            nameAr: row.product_variants.products.name_ar,
            nameEn: row.product_variants.products.name_en,
          })),
      };
    }
  }
}

async function loadWaitlist(
  supabase: AdminSupabaseClient,
): Promise<QueryState<number>> {
  const { count, error } = await supabase
    .from("waitlist_subscribers")
    .select("id", { count: "exact", head: true });
  if (error || count === null) {
    logQueryFailure("waitlist_subscribers", error ?? new Error("Missing count"));
    return { status: "error" };
  }
  return { status: "ready", data: count };
}

async function loadFinancialSnapshot(
  supabase: AdminSupabaseClient,
  orders: readonly OrderRow[],
): Promise<AdminOverviewData["financial"]> {
  const deliveredOrders = orders.filter((order) => order.status === "delivered");
  const deliveredRevenue = deliveredOrders.reduce(
    (total, order) =>
      total + BigInt(order.total_piasters ?? "0"),
    BigInt(0),
  );
  const deliveredOrderIds = deliveredOrders.map((order) => order.id);
  const itemRows: z.infer<typeof orderItemCostRowSchema>[] = [];

  for (let start = 0; start < deliveredOrderIds.length; start += 100) {
    const { data, error } = await supabase
      .from("order_items")
      .select("order_id, variant_id, quantity")
      .in("order_id", deliveredOrderIds.slice(start, start + 100));
    if (error) {
      logQueryFailure("delivered order items", error);
      return { status: "error" };
    }
    const parsed = z.array(orderItemCostRowSchema).safeParse(data);
    if (!parsed.success) {
      logQueryFailure("delivered order items response validation", parsed.error);
      return { status: "error" };
    }
    itemRows.push(...parsed.data);
  }

  const variantIds = [...new Set(itemRows.map((item) => item.variant_id))];
  const costsByVariant = new Map<string, bigint>();
  for (let start = 0; start < variantIds.length; start += 100) {
    const { data, error } = await supabase
      .from("inventory_costs")
      .select("variant_id, unit_cost_piasters")
      .in("variant_id", variantIds.slice(start, start + 100));
    if (error) {
      logQueryFailure("owner inventory costs", error);
      return { status: "error" };
    }
    const parsed = z.array(inventoryCostRowSchema).safeParse(data);
    if (!parsed.success) {
      logQueryFailure("owner inventory costs response validation", parsed.error);
      return { status: "error" };
    }
    for (const row of parsed.data) {
      costsByVariant.set(row.variant_id, BigInt(row.unit_cost_piasters));
    }
  }

  const missingItems = itemRows.filter(
    (item) => !costsByVariant.has(item.variant_id),
  );
  const missingOrderIds = new Set(missingItems.map((item) => item.order_id));
  const ordersWithItems = new Set(itemRows.map((item) => item.order_id));
  for (const orderId of deliveredOrderIds) {
    if (!ordersWithItems.has(orderId)) {
      missingOrderIds.add(orderId);
    }
  }
  let productCosts = BigInt(0);
  for (const item of itemRows) {
    const unitCost = costsByVariant.get(item.variant_id);
    if (unitCost !== undefined) {
      productCosts += unitCost * BigInt(item.quantity);
    }
  }

  let expenses = BigInt(0);
  const pageSize = 1000;
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await supabase
      .from("business_expenses")
      .select("amount_piasters")
      .order("incurred_on", { ascending: true })
      .range(start, start + pageSize - 1);
    if (error) {
      logQueryFailure("business_expenses", error);
      return { status: "error" };
    }
    const parsed = z.array(expenseRowSchema).safeParse(data);
    if (!parsed.success) {
      logQueryFailure("business_expenses response validation", parsed.error);
      return { status: "error" };
    }
    expenses += parsed.data.reduce(
      (sum, expense) => sum + BigInt(expense.amount_piasters),
      BigInt(0),
    );
    if (parsed.data.length < pageSize) {
      break;
    }
  }

  const costsComplete =
    missingItems.length === 0 &&
    deliveredOrderIds.every((orderId) => ordersWithItems.has(orderId));
  const costTotal = costsComplete ? productCosts : null;
  const contribution = costTotal === null ? null : deliveredRevenue - costTotal;

  return {
    status: "ready",
    data: {
      deliveredRevenuePiasters: deliveredRevenue.toString(),
      productCostsPiasters: costTotal?.toString() ?? null,
      expensesPiasters: expenses.toString(),
      contributionAfterCostsPiasters: contribution?.toString() ?? null,
      balanceAfterExpensesPiasters:
        contribution === null ? null : (contribution - expenses).toString(),
      missingItemCount: missingItems.length,
      missingOrderCount: missingOrderIds.size,
    },
  };
}

export async function createAdminOverview({
  role,
  supabase,
}: Readonly<{
  role: AdminRole;
  supabase: AdminSupabaseClient;
}>): Promise<AdminOverviewData> {
  const canReadOrders = role !== "catalog_manager";
  const canReadInventory =
    role === "owner" ||
    role === "catalog_manager" ||
    role === "fulfillment_operator";
  const canReadWaitlist = role === "owner" || role === "support";
  const loadedOrders = canReadOrders
    ? await loadOrders(supabase, role === "owner")
    : null;
  const inventory = canReadInventory ? await loadInventory(supabase) : null;
  const waitlist = canReadWaitlist ? await loadWaitlist(supabase) : null;

  let orders: AdminOverviewData["orders"] = null;
  let financial: AdminOverviewData["financial"] = null;

  if (loadedOrders?.status === "ready") {
    const rows = loadedOrders.data;
    const pending = sumGroup(rows, ["pending_confirmation"]);
    const inProgress = sumGroup(rows, ["confirmed", "processing"]);
    const shipped = sumGroup(rows, ["shipped"]);
    const delivered = sumGroup(rows, ["delivered"]);
    const cancelledReturned = sumGroup(rows, ["cancelled", "returned"]);
    const finalizedCount =
      delivered.count + cancelledReturned.count;

    orders = {
      status: "ready",
      data: {
        totalCount: rows.length,
        groups: {
          pending: toOrderGroup(pending),
          inProgress: toOrderGroup(inProgress),
          shipped: toOrderGroup(shipped),
          delivered: toOrderGroup(delivered),
          cancelledReturned: toOrderGroup(cancelledReturned),
        },
        deliveryRate:
          finalizedCount === 0
            ? null
            : (delivered.count / finalizedCount) * 100,
        refusalReturnRate:
          finalizedCount === 0
            ? null
            : (cancelledReturned.count / finalizedCount) * 100,
      },
    };

    if (role === "owner") {
      financial = await loadFinancialSnapshot(supabase, rows);
    }
  } else if (loadedOrders?.status === "error") {
    orders = { status: "error" };
    if (role === "owner") {
      financial = { status: "error" };
    }
  }

  if (role === "owner" && !loadedOrders) {
    financial = { status: "error" };
  }

  return { orders, inventory, waitlist, financial };
}

export function formatOverviewMoney(amount: string, locale: "ar" | "en") {
  return formatPiasters(amount, locale);
}

export function formatOverviewCount(count: number, locale: "ar" | "en") {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG").format(
    count,
  );
}

export function formatOverviewRate(rate: number | null, locale: "ar" | "en") {
  if (rate === null || !Number.isFinite(rate)) {
    return "—";
  }
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG", {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(rate / 100);
}
