import type { Product, ProductVariant, UserSummary } from "../types";

const RANK: Record<string, number> = { Bronze: 0, Silver: 1, Gold: 2, Platinum: 3 };

/** False while a piece belongs to a collection that has not launched for this shopper. The server checks again. */
export function canBuy(product: Pick<Product, "launch_at" | "early_access_tier">, user: UserSummary | null): boolean {
  if (!product.launch_at || new Date(product.launch_at) <= new Date()) return true;
  return !!product.early_access_tier && !!user && RANK[user.tier] >= RANK[product.early_access_tier];
}

export const variantPrice = (product: Product, variant?: ProductVariant | null) => variant?.price_override ?? product.effective_price;

const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "3XL"];

export function sortSizes(sizes: string[]): string[] {
  const rank = (s: string) => (SIZE_ORDER.includes(s) ? SIZE_ORDER.indexOf(s) : 100 + (parseFloat(s) || 0));
  return [...new Set(sizes)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

export function productColors(product: Product): { name: string; hex: string }[] {
  const seen = new Map(product.variants.map((v) => [v.color, v.color_hex]));
  return [...seen].map(([name, hex]) => ({ name, hex }));
}

export const isOneSize = (product: Product) => new Set(product.variants.map((v) => v.size)).size === 1;

export const OCCASIONS = ["casual", "office", "party", "wedding", "vacation"];
