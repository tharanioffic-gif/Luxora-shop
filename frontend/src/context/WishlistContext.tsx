import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, errorMessage } from "../lib/api";
import type { WishlistItem } from "../types";
import { useAuth } from "./AuthContext";
import { useToast } from "./ToastContext";

interface WishlistContextValue {
  items: WishlistItem[];
  loading: boolean;
  isWishlisted: (productId: string) => boolean;
  toggle: (productId: string, variantId?: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const WishlistContext = createContext<WishlistContextValue | null>(null);

export const WishlistProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const userId = user?.id;

  const refresh = useCallback(async () => {
    try {
      setItems(userId ? (await api.get<{ items: WishlistItem[] }>("/wishlist")).items : []);
    } catch (err) {
      showToast(errorMessage(err), "error");
    } finally {
      setLoading(false);
    }
  }, [userId, showToast]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const isWishlisted = useCallback((productId: string) => items.some((i) => i.product_id === productId), [items]);

  const toggle = useCallback(
    async (productId: string, variantId?: string) => {
      if (!userId) {
        showToast("Sign in to save pieces to your wishlist.", "info");
        navigate("/login", { state: { from: location.pathname + location.search } });
        return;
      }
      const saved = isWishlisted(productId);
      try {
        if (saved) await api.del(`/wishlist/${productId}`);
        else await api.post("/wishlist", { product_id: productId, variant_id: variantId });
        showToast(saved ? "Removed from your wishlist." : "Saved to your wishlist.");
      } catch (err) {
        showToast(errorMessage(err), "error");
      }
      await refresh();
    },
    [userId, isWishlisted, refresh, showToast, navigate, location.pathname, location.search],
  );

  return <WishlistContext.Provider value={{ items, loading, isWishlisted, toggle, refresh }}>{children}</WishlistContext.Provider>;
};

export const useWishlist = () => {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error("useWishlist must be used inside WishlistProvider");
  return ctx;
};
