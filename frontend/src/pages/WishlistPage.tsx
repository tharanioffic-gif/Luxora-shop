import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Heart } from "lucide-react";
import { api, errorMessage, mediaUrl } from "../lib/api";
import { formatINR } from "../lib/format";
import { useTitle } from "../lib/hooks";
import { useCart } from "../context/CartContext";
import { useToast } from "../context/ToastContext";
import { useWishlist } from "../context/WishlistContext";
import type { WishlistItem } from "../types";
import { SavedOutfits } from "../components/product/SavedOutfits";
import { EmptyState } from "../components/ui/EmptyState";
import { Checkbox } from "../components/ui/Field";
import { PageHead } from "../components/ui/Section";
import { ProductGridSkeleton } from "../components/ui/Skeleton";

export const WishlistPage: React.FC = () => {
  useTitle("Wishlist");
  const { items, loading } = useWishlist();
  return (
    <div className="page">
      <PageHead title="Wishlist">We will tell you when a saved piece drops in price.</PageHead>
      {loading ? (
        <ProductGridSkeleton count={4} />
      ) : items.length ? (
        <ul className="grid grid-cols-2 gap-x-3 gap-y-10 sm:gap-x-5 lg:grid-cols-4">
          {items.map((i) => (
            <Item key={i.id} item={i} />
          ))}
        </ul>
      ) : (
        <EmptyState icon={<Heart />} title="Nothing saved yet" description="Tap the heart on any piece to keep it here." actionLabel="Find something to save" actionTo="/shop" />
      )}
      <section className="mt-20 border-t border-beige pt-12">
        <h2 className="mb-6 text-3xl">Saved outfits</h2>
        <SavedOutfits />
      </section>
    </div>
  );
};

const Item: React.FC<{ item: WishlistItem }> = ({ item }) => {
  const { addItem } = useCart();
  const { toggle, refresh } = useWishlist();
  const { showToast } = useToast();
  const available = item.variants.filter((v) => v.available_stock > 0);
  const [variantId, setVariantId] = useState(available.length === 1 ? available[0].id : "");

  const move = async () => {
    if (await addItem(item.product_id, variantId)) {
      await api.del(`/wishlist/${item.product_id}`).catch(() => undefined);
      await refresh();
    }
  };
  const setAlert = async (enabled: boolean) => {
    try {
      await api.put(`/wishlist/${item.product_id}/restock-alert?enabled=${enabled}`);
      await refresh();
      showToast(enabled ? "We will tell you when it is back." : "Alert switched off.");
    } catch (err) {
      showToast(errorMessage(err), "error");
    }
  };

  return (
    <li className="flex flex-col">
      <Link to={`/product/${item.slug}`} className="block aspect-[3/4] overflow-hidden bg-cream">
        <img src={mediaUrl(item.image_url)} alt="" loading="lazy" className="h-full w-full object-cover" />
      </Link>
      <h2 className="mt-3 font-sans text-[15px] tracking-normal">
        <Link to={`/product/${item.slug}`} className="hover:text-gold-dark">
          {item.name}
        </Link>
      </h2>
      <p className="text-[15px]">
        {formatINR(item.effective_price)}
        {item.price_dropped && <span className="ml-2 text-sm text-moss">was {formatINR(item.saved_price)} when you saved it</span>}
      </p>
      <div className="mt-auto space-y-2 pt-3">
        {!item.is_live ? (
          <p className="text-sm text-taupe">Not launched yet</p>
        ) : available.length ? (
          <>
            {available.length > 1 && (
              <select aria-label={`Size and colour of ${item.name}`} value={variantId} onChange={(e) => setVariantId(e.target.value)} className="input-luxury px-3 py-2 text-sm">
                <option value="">Size and colour</option>
                {available.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.size}, {v.color}
                  </option>
                ))}
              </select>
            )}
            <button disabled={!variantId} onClick={move} className="btn-luxury btn-small w-full">
              Move to bag
            </button>
          </>
        ) : (
          <Checkbox label={<span className="text-sm">Tell me when it is back</span>} checked={item.notify_on_restock} onChange={setAlert} />
        )}
        <button onClick={() => toggle(item.product_id)} className="w-full py-1.5 text-sm text-taupe underline underline-offset-4">
          Remove
        </button>
      </div>
    </li>
  );
};
