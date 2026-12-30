import React from "react";
import { MemoryRouter } from "react-router-dom";
import { render } from "@testing-library/react";
import { AuthProvider } from "../src/context/AuthContext";
import { CartProvider } from "../src/context/CartContext";
import { ToastProvider } from "../src/context/ToastContext";
import { WishlistProvider } from "../src/context/WishlistContext";
import type { Product } from "../src/types";

export const renderApp = (ui: React.ReactElement, path = "/") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <WishlistProvider>{ui}</WishlistProvider>
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  );

let n = 0;
export function makeProduct(overrides: Record<string, unknown> = {}): Product {
  n += 1;
  return {
    id: `p${n}`,
    sku: `SKU-${n}`,
    name: "Aurelia Silk Gown",
    slug: `aurelia-silk-gown-${n}`,
    brand: "LUXORA",
    category_name: "Dresses",
    gender: "women",
    price: 18900,
    discount_price: 15900,
    effective_price: 15900,
    discount_percent: 16,
    is_new_arrival: true,
    is_limited_edition: true,
    outfit_slot: "dress",
    occasions: [],
    style_tags: [],
    total_stock: 5,
    launch_at: null,
    early_access_tier: null,
    images: [{ id: "i1", url: "/images/hero-campaign.webp", alt_text: "Gown", color: null, is_primary: true, sort_order: 0 }],
    variants: [
      { id: `v${n}-m`, sku: "A", size: "M", color: "Ivory", color_hex: "#F5F0E6", price_override: null, available_stock: 5, low_stock_threshold: 2, is_active: true },
      { id: `v${n}-l`, sku: "B", size: "L", color: "Ivory", color_hex: "#F5F0E6", price_override: null, available_stock: 0, low_stock_threshold: 2, is_active: true },
    ],
    ...overrides,
  } as unknown as Product;
}

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
