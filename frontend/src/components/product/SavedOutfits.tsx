import React from "react";
import { Link } from "react-router-dom";
import { api, mediaUrl } from "../../lib/api";
import { formatINR, plural } from "../../lib/format";
import { useAction, useApi } from "../../lib/hooks";
import { useCart } from "../../context/CartContext";
import { useToast } from "../../context/ToastContext";
import type { OutfitView } from "../../types";

export async function shareLink(path: string, title: string, notify: (message: string) => void) {
  const url = `${window.location.origin}${path}`;
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    await navigator.share({ title, url }).catch(() => undefined);
    return;
  }
  await navigator.clipboard.writeText(url);
  notify("Link copied.");
}

export const outfitLines = (outfit: OutfitView) =>
  outfit.pieces
    .filter((p) => p.variant_id && p.product.variants.some((v) => v.id === p.variant_id && v.available_stock > 0))
    .map((p) => ({ product_id: p.product.id, variant_id: p.variant_id!, quantity: 1 }));

export const SavedOutfits: React.FC<{ version?: number }> = ({ version = 0 }) => {
  const { data, setData } = useApi<OutfitView[]>(`/ai/outfits?v=${version}`);
  const { addItems } = useCart();
  const { showToast } = useToast();
  const { busy, run } = useAction();
  if (!data) return null;
  if (!data.length) {
    return (
      <p className="text-taupe">
        Outfits you save in the <Link to="/outfit-builder" className="underline">outfit builder</Link> are kept here.
      </p>
    );
  }
  return (
    <ul className="grid gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
      {data.map((o) => {
        const lines = outfitLines(o);
        return (
          <li key={o.id}>
            <div className="grid h-52 grid-flow-col gap-1 bg-cream">
              {o.pieces.slice(0, 4).map(({ product }) => (
                <Link key={product.id} to={`/product/${product.slug}`} className="h-52 min-w-0">
                  <img src={mediaUrl(product.images[0]?.url)} alt={product.name} loading="lazy" className="h-full w-full object-cover" />
                </Link>
              ))}
            </div>
            <h3 className="mt-3 text-xl">{o.name}</h3>
            <p className="text-taupe">
              {plural(o.pieces.length, "piece")}, {formatINR(o.total_price)}
              {o.unavailable_count > 0 && `. ${plural(o.unavailable_count, "piece")} no longer sold`}
            </p>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[15px]">
              {lines.length > 0 && (
                <button disabled={busy} onClick={() => addItems(lines)} className="underline underline-offset-4">
                  Add {lines.length === o.pieces.length ? "all" : plural(lines.length, "piece")} to bag
                </button>
              )}
              {o.share_token && (
                <button onClick={() => shareLink(`/look/${o.share_token}`, o.name, showToast)} className="underline underline-offset-4">
                  Share
                </button>
              )}
              <button disabled={busy} onClick={() => run(async () => { await api.del(`/ai/outfits/${o.id}`); setData((list) => list.filter((x) => x.id !== o.id)); }, "Outfit deleted.")} className="text-taupe underline underline-offset-4">
                Delete
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
};
