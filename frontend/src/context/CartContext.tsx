import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, errorMessage } from "../lib/api";
import type { CartSummary } from "../types";
import { useAuth } from "./AuthContext";
import { useToast } from "./ToastContext";

const EMPTY_CART: CartSummary = {
  items: [],
  item_count: 0,
  subtotal: 0,
  coupon_code: null,
  coupon_message: "",
  discount_amount: 0,
  loyalty_discount: 0,
  points_used: 0,
  max_redeemable_points: 0,
  tax_amount: 0,
  shipping_amount: 0,
  free_shipping_threshold: 0,
  free_shipping_eligible: false,
  amount_to_free_shipping: 0,
  total: 0,
};

export interface CartLine {
  product_id: string;
  variant_id: string;
  quantity: number;
}

interface CartContextValue {
  cart: CartSummary;
  loading: boolean;
  error: string | null;
  refreshCart: () => Promise<void>;
  /** Signed-out shoppers are sent to sign in, and the pieces are added as soon as they do. */
  addItems: (lines: CartLine[]) => Promise<boolean>;
  addItem: (productId: string, variantId: string, quantity?: number) => Promise<boolean>;
  updateQty: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  applyCoupon: (code: string) => Promise<void>;
  removeCoupon: () => Promise<void>;
}

const CartContext = createContext<CartContextValue | null>(null);
const PENDING_KEY = "luxora_pending_bag";

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [cart, setCart] = useState<CartSummary>(EMPTY_CART);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const userId = user?.id;

  const refreshCart = useCallback(async () => {
    if (!userId) return setCart(EMPTY_CART);
    setLoading(true);
    setError(null);
    try {
      setCart(await api.get<CartSummary>("/cart"));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  const change = useCallback(
    async (request: Promise<CartSummary>, message?: string) => {
      try {
        setCart(await request);
        if (message) showToast(message);
        return true;
      } catch (err) {
        showToast(errorMessage(err), "error");
        return false;
      }
    },
    [showToast],
  );

  useEffect(() => {
    const pending = userId && sessionStorage.getItem(PENDING_KEY);
    if (!pending) {
      refreshCart();
      return;
    }
    sessionStorage.removeItem(PENDING_KEY);
    change(api.post<CartSummary>("/cart/items/bulk", { items: JSON.parse(pending) }), "Added to your bag.").then((ok) => {
      if (!ok) refreshCart();
    });
  }, [userId, refreshCart, change]);

  const addItems = useCallback(
    async (lines: CartLine[]) => {
      if (!userId) {
        sessionStorage.setItem(PENDING_KEY, JSON.stringify(lines));
        showToast("Sign in and we will add this to your bag.", "info");
        navigate("/login", { state: { from: location.pathname + location.search } });
        return false;
      }
      return change(
        api.post<CartSummary>("/cart/items/bulk", { items: lines }),
        lines.length > 1 ? `${lines.length} pieces added to your bag.` : "Added to your bag.",
      );
    },
    [userId, change, showToast, navigate, location.pathname, location.search],
  );

  const addItem = useCallback(
    (product_id: string, variant_id: string, quantity = 1) => addItems([{ product_id, variant_id, quantity }]),
    [addItems],
  );
  const updateQty = useCallback(
    async (id: string, quantity: number) => void (await change(api.put<CartSummary>(`/cart/items/${id}`, { quantity }))),
    [change],
  );
  const removeItem = useCallback(
    async (id: string) => void (await change(api.del<CartSummary>(`/cart/items/${id}`), "Removed from your bag.")),
    [change],
  );

  // These throw, so that the coupon form can show the reason beside the field.
  const applyCoupon = useCallback(async (code: string) => setCart(await api.post<CartSummary>("/cart/coupon", { code })), []);
  const removeCoupon = useCallback(async () => setCart(await api.del<CartSummary>("/cart/coupon")), []);

  return (
    <CartContext.Provider value={{ cart, loading, error, refreshCart, addItems, addItem, updateQty, removeItem, applyCoupon, removeCoupon }}>
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
};
