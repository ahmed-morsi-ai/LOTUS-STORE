import { z } from "zod";

export const cartLineSchema = z
  .object({
    variant_id: z.string().uuid(),
    quantity: z.number().int().min(1).max(99),
  })
  .strict();

export const cartLinesSchema = z
  .array(cartLineSchema)
  .max(50)
  .superRefine((lines, context) => {
    const seen = new Set<string>();
    lines.forEach((line, index) => {
      if (seen.has(line.variant_id)) {
        context.addIssue({
          code: "custom",
          message: "Cart variant IDs must be unique",
          path: [index, "variant_id"],
        });
      }
      seen.add(line.variant_id);
    });
  });

export const cartStateSchema = z
  .object({
    version: z.literal(1),
    lines: cartLinesSchema,
  })
  .strict();

export type CartLine = z.infer<typeof cartLineSchema>;
export type CartState = z.infer<typeof cartStateSchema>;

const storageKey = "lotus.cart.v1";
const emptyCart: CartState = { version: 1, lines: [] };
const serverSnapshot = { lines: emptyCart.lines, hydrated: false };
type CartSnapshot = Readonly<{
  lines: CartLine[];
  hydrated: boolean;
}>;
let snapshot: CartSnapshot = serverSnapshot;
let initialized = false;
const listeners = new Set<() => void>();

export function readPersistedCart(): CartState {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw === null) {
      return emptyCart;
    }

    const parsed = cartStateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      console.error("Discarding invalid saved cart state", parsed.error);
      window.localStorage.removeItem(storageKey);
      return emptyCart;
    }

    return parsed.data;
  } catch (error) {
    console.error("Unable to read saved cart state", error);
    return emptyCart;
  }
}

export function writePersistedCart(state: CartState) {
  const parsed = cartStateSchema.safeParse(state);
  if (!parsed.success) {
    console.error("Refusing to persist invalid cart state", parsed.error);
    return;
  }

  try {
    window.localStorage.setItem(storageKey, JSON.stringify(parsed.data));
  } catch (error) {
    console.error("Unable to persist cart state", error);
  }
}

export function getCartSnapshot(): CartSnapshot {
  if (typeof window === "undefined") {
    return serverSnapshot;
  }
  if (!initialized) {
    snapshot = { lines: readPersistedCart().lines, hydrated: true };
    initialized = true;
  }
  return snapshot;
}

export function getServerCartSnapshot(): CartSnapshot {
  return serverSnapshot;
}

export function subscribeToCart(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function updateCartLines(lines: CartLine[]) {
  const parsed = cartLinesSchema.safeParse(lines);
  if (!parsed.success) {
    console.error("Refusing to update invalid cart lines", parsed.error);
    return;
  }

  const state: CartState = { version: 1, lines: parsed.data };
  writePersistedCart(state);
  initialized = true;
  snapshot = { lines: parsed.data, hydrated: true };
  listeners.forEach((listener) => listener());
}
