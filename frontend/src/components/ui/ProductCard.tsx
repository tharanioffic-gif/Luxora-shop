import React, { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Heart, Plus, X } from "lucide-react";
import type { Product } from "../../types";
import { mediaUrl } from "../../lib/api";
import { canBuy, productColors, sortSizes } from "../../lib/catalog";
import { formatDate, formatINR } from "../../lib/format";
import { fadeUp } from "../../lib/motion";
import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../context/CartContext";
import { useWishlist } from "../../context/WishlistContext";

export const Price: React.FC<{ product: Product; className?: string }> = ({ product, className = "" }) => (
  <span className={`flex flex-wrap items-baseline gap-x-2 ${className}`}>
    <span>{formatINR(product.effective_price)}</span>
    {product.discount_percent > 0 && (
      <span className="text-[0.88em] text-taupe">
        <s>{formatINR(product.price)}</s> <span className="text-clay">{product.discount_percent}% off</span>
      </span>
    )}
  </span>
);

export const ProductCard: React.FC<{ product: Product; layout?: "grid" | "list" }> = ({ product, layout = "grid" }) => {
  const { user } = useAuth();
  const { isWishlisted, toggle } = useWishlist();
  const { addItem } = useCart();
  const [picking, setPicking] = useState(false);

  const liked = isWishlisted(product.id);
  const buyable = canBuy(product, user);
  const inStock = product.variants.filter((v) => v.available_stock > 0);
  const colors = productColors(product);
  // Quick add offers one colour; the product page has the rest.
  const quick = inStock.filter((v) => v.color === inStock[0].color);
  const [front, back] = product.images;
  const href = `/product/${product.slug}`;
  const list = layout === "list";

  const badge = !buyable
    ? `Arrives ${formatDate(product.launch_at).replace(/ \d{4}$/, "")}`
    : product.total_stock <= 0
      ? "Sold out"
      : product.is_limited_edition
        ? "Limited edition"
        : product.is_new_arrival
          ? "New"
          : null;

  return (
    <motion.article {...fadeUp} data-testid="product-card" className={`group relative ${list ? "grid grid-cols-[8rem_1fr] gap-5 sm:grid-cols-[13rem_1fr] sm:gap-8" : ""}`}>
      <div className="relative aspect-[3/4] overflow-hidden bg-cream">
        <Link to={href} tabIndex={-1} aria-hidden className="block h-full">
          <img
            src={mediaUrl(front?.url)}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-[1200ms] ease-out group-hover:scale-[1.04]"
          />
          {back && (
            <img
              src={mediaUrl(back.url)}
              alt=""
              loading="lazy"
              className="absolute inset-0 hidden h-full w-full object-cover opacity-0 transition-opacity duration-700 group-hover:opacity-100 lg:block"
            />
          )}
        </Link>
        {badge && <span className="absolute left-0 top-3 bg-ivory px-2.5 py-1 text-xs">{badge}</span>}

        {buyable && inStock.length > 0 && !list && (
          <>
            {picking ? (
              <div className="absolute inset-x-0 bottom-0 bg-ivory/95 p-3" role="group" aria-label={`Choose a size of ${product.name}`}>
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span>
                    {quick[0].color}
                    {colors.length > 1 && (
                      <Link to={href} className="ml-2 underline underline-offset-2">
                        more colours
                      </Link>
                    )}
                  </span>
                  <button onClick={() => setPicking(false)} aria-label="Close sizes" className="-m-2 p-2">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {sortSizes(quick.map((v) => v.size)).map((size) => (
                    <button
                      key={size}
                      onClick={() => {
                        setPicking(false);
                        addItem(product.id, quick.find((v) => v.size === size)!.id);
                      }}
                      className="min-h-[2.25rem] min-w-[2.25rem] border border-sand px-2 text-xs hover:border-obsidian hover:bg-obsidian hover:text-ivory"
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <button
                onClick={() => (quick.length === 1 ? addItem(product.id, quick[0].id) : setPicking(true))}
                aria-label={`Add ${product.name} to bag`}
                className="absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center bg-ivory transition-all duration-300 hover:bg-obsidian hover:text-ivory focus-visible:opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
              >
                <Plus className="h-[18px] w-[18px]" strokeWidth={1.5} />
              </button>
            )}
          </>
        )}
      </div>

      <button
        onClick={() => toggle(product.id, inStock[0]?.id ?? product.variants[0]?.id)}
        aria-label={liked ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
        aria-pressed={liked}
        className={`flex h-10 w-10 items-center justify-center ${list ? "absolute right-0 top-0" : "absolute right-1 top-1"}`}
      >
        <Heart className={`h-5 w-5 transition-colors ${liked ? "fill-obsidian" : "fill-ivory/70 hover:fill-ivory"}`} strokeWidth={1.3} />
      </button>

      <div className={list ? "flex flex-col justify-center pr-12" : "pt-3.5"}>
        <h3 className={`font-sans tracking-normal ${list ? "text-lg" : "text-[15px]"}`}>
          <Link to={href} className="hover:text-gold-dark">
            {product.name}
          </Link>
        </h3>
        <Price product={product} className="mt-0.5 text-[15px]" />
        {list && <p className="mt-3 line-clamp-2 max-w-lg text-taupe">{product.description}</p>}
        {(colors.length > 1 || list) && (
          <div className="mt-2.5 flex gap-1.5" role="img" aria-label={`Colours: ${colors.map((c) => c.name).join(", ")}`}>
            {colors.map((c) => (
              <span key={c.name} className="h-3 w-3 rounded-full border border-obsidian/20" style={{ backgroundColor: c.hex }} />
            ))}
          </div>
        )}
      </div>
    </motion.article>
  );
};

export const ProductGrid: React.FC<{ products: Product[]; layout?: "grid" | "list" }> = ({ products, layout = "grid" }) => (
  <div className={layout === "list" ? "space-y-8" : "grid grid-cols-2 gap-x-3 gap-y-10 sm:gap-x-5 lg:grid-cols-4"}>
    {products.map((p) => (
      <ProductCard key={p.id} product={p} layout={layout} />
    ))}
  </div>
);
