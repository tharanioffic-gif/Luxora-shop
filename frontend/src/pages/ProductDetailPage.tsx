import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Heart, Plus } from "lucide-react";
import { canBuy, isOneSize, productColors, sortSizes, variantPrice } from "../lib/catalog";
import { formatDate, formatINR } from "../lib/format";
import { useApi, useTitle } from "../lib/hooks";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useWishlist } from "../context/WishlistContext";
import type { Product } from "../types";
import { SizeRecommenderModal } from "../components/ai/SizeRecommenderModal";
import { SizeTable } from "../components/ai/SizeTable";
import { Gallery } from "../components/product/Gallery";
import { NotifyForm } from "../components/product/NotifyForm";
import { Reviews } from "../components/product/Reviews";
import { CountdownTimer } from "../components/ui/CountdownTimer";
import { EmptyState, ErrorState } from "../components/ui/EmptyState";
import { Modal } from "../components/ui/Modal";
import { ProductGrid } from "../components/ui/ProductCard";
import { SectionHead } from "../components/ui/Section";
import { Skeleton } from "../components/ui/Skeleton";
import { StarRating } from "../components/ui/StarRating";

interface Detail {
  product: Product;
  related_products: Product[];
  complete_the_look: Product[];
}

export const ProductDetailPage: React.FC = () => {
  const { slug } = useParams();
  const { data, error, loading, reload } = useApi<Detail>(`/catalog/products/${slug}`);
  useTitle(data?.product.name);

  if (error) {
    return error.includes("not found") ? (
      <EmptyState title="We no longer sell this" description="The piece may have been withdrawn, or the link is out of date." actionLabel="See the collection" actionTo="/shop" />
    ) : (
      <ErrorState message={error} onRetry={reload} />
    );
  }
  // While moving between products, the previous one must not stay on screen as if it were the new one.
  if (!data || (loading && data.product.slug !== slug)) {
    return (
      <div role="status" aria-label="Loading" className="page grid gap-10 py-8 lg:grid-cols-[1.25fr_1fr] lg:gap-16">
        <Skeleton className="aspect-[3/4]" />
        <div className="space-y-5 pt-4">
          <Skeleton className="h-12 w-3/4" />
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-40" />
        </div>
      </div>
    );
  }
  return <ProductView key={data.product.id} {...data} reload={reload} />;
};

const ProductView: React.FC<Detail & { reload: () => void }> = ({ product, related_products, complete_the_look, reload }) => {
  const { user } = useAuth();
  const { addItem } = useCart();
  const { isWishlisted, toggle } = useWishlist();
  const navigate = useNavigate();

  const colors = productColors(product);
  const oneSize = isOneSize(product);
  const [color, setColor] = useState((product.variants.find((v) => v.available_stock > 0) ?? product.variants[0])?.color ?? "");
  const [size, setSize] = useState(oneSize ? product.variants[0].size : "");
  const [askSize, setAskSize] = useState(false);
  const [finderOpen, setFinderOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const ofColor = product.variants.filter((v) => v.color === color);
  const variant = ofColor.find((v) => v.size === size);
  const buyable = canBuy(product, user);
  const soldOut = product.total_stock <= 0;
  const variantOut = !!variant && variant.available_stock <= 0;
  const liked = isWishlisted(product.id);
  const price = variantPrice(product, variant);

  useEffect(() => {
    if (size) setAskSize(false);
  }, [size]);

  const add = async (then?: string) => {
    if (!variant) return setAskSize(true);
    setBusy(true);
    const ok = await addItem(product.id, variant.id);
    setBusy(false);
    if (ok && then) navigate(then);
  };

  return (
    <>
      <div className="page">
        <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 py-5 text-sm text-taupe">
          <Link to="/shop" className="hover:text-obsidian">Shop</Link>
          <span aria-hidden>/</span>
          <Link to={`/shop?category=${product.category_slug}`} className="hover:text-obsidian">{product.category_name}</Link>
        </nav>

        <div className="grid gap-8 lg:grid-cols-[1.25fr_1fr] lg:gap-16">
          <Gallery product={product} color={color} />

          <div className="lg:sticky lg:top-28 lg:self-start">
            <div className="flex items-start justify-between gap-4">
              <h1 className="text-4xl leading-[1.08] sm:text-5xl">{product.name}</h1>
              <button onClick={() => toggle(product.id, variant?.id ?? ofColor[0]?.id)} aria-pressed={liked} aria-label={liked ? "Remove from wishlist" : "Save to wishlist"} className="-mr-2 mt-1 p-2.5">
                <Heart className={`h-6 w-6 ${liked ? "fill-obsidian" : "hover:fill-beige"}`} strokeWidth={1.3} />
              </button>
            </div>
            <div className="mt-4 flex flex-wrap items-baseline gap-x-3 text-xl">
              <span data-testid="price">{formatINR(price)}</span>
              {price < product.price && (
                <>
                  <s className="text-base text-taupe">{formatINR(product.price)}</s>
                  <span className="text-base text-clay">{Math.round((1 - price / product.price) * 100)}% off</span>
                </>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-taupe">
              <span>GST is added at checkout</span>
              {product.review_count > 0 && (
                <a href="#reviews" className="hover:underline">
                  <StarRating rating={product.rating_avg} count={product.review_count} />
                </a>
              )}
            </div>

            <p className="mt-6 leading-relaxed text-charcoal">{product.description}</p>

            {product.is_limited_edition && buyable && !soldOut && (
              <p className="mt-5 border-l-2 border-gold pl-4">Limited edition. {product.total_stock} left in all sizes and colours, and it will not be made again.</p>
            )}

            <fieldset className="mt-8">
              <legend className="mb-3">
                <span className="font-medium">Colour</span> <span className="text-taupe">{color}</span>
              </legend>
              <div className="flex flex-wrap gap-3">
                {colors.map((c) => (
                  <button key={c.name} onClick={() => setColor(c.name)} aria-label={c.name} aria-pressed={c.name === color} className={`h-10 w-10 rounded-full p-1 ring-1 ${c.name === color ? "ring-2 ring-obsidian" : "ring-sand hover:ring-obsidian"}`}>
                    <span className="block h-full w-full rounded-full border border-obsidian/15" style={{ backgroundColor: c.hex }} />
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="mt-7">
              <legend className="float-left font-medium">Size</legend>
              {product.size_chart && (
                <div className="mb-3 flex justify-end gap-5 text-sm">
                  <button onClick={() => setGuideOpen(true)} className="underline underline-offset-4">Size guide</button>
                  <button onClick={() => setFinderOpen(true)} className="underline underline-offset-4">Find my size</button>
                </div>
              )}
              <div className="clear-both flex flex-wrap gap-2 pt-1">
                {oneSize ? (
                  <span className="text-taupe">This piece comes in one size.</span>
                ) : (
                  sortSizes(product.variants.map((v) => v.size)).map((s) => {
                    const option = ofColor.find((v) => v.size === s);
                    const out = !option || option.available_stock <= 0;
                    return (
                      <button
                        key={s}
                        onClick={() => setSize(s)}
                        disabled={!option}
                        aria-pressed={size === s}
                        aria-label={`Size ${s}${out ? ", out of stock" : ""}`}
                        className={`chip min-w-[3.25rem] justify-center disabled:opacity-30 ${out && size !== s ? "text-taupe line-through decoration-taupe/60" : ""}`}
                      >
                        {s}
                      </button>
                    );
                  })
                )}
              </div>
              {askSize && <p role="alert" className="mt-3 text-clay">Choose a size first.</p>}
            </fieldset>

            {variant && buyable && (
              <p className={`mt-4 text-sm ${variantOut ? "text-clay" : "text-moss"}`} role="status">
                {variantOut ? "Out of stock in this size and colour" : variant.available_stock <= variant.low_stock_threshold ? `Only ${variant.available_stock} left` : "In stock"}
              </p>
            )}

            <div className="mt-6 space-y-3">
              {!buyable ? (
                <div className="border border-sand p-5">
                  <p className="mb-5">
                    Part of {product.collection_name}. Opens {formatDate(product.launch_at, true)}.
                    {product.early_access_tier && ` ${product.early_access_tier} members can buy it now.`}
                  </p>
                  <CountdownTimer targetDate={product.launch_at!} onDone={reload} />
                  <div className="mt-6">
                    <NotifyForm target={{ alert_type: "collection_launch", collection_id: product.collection_id! }} label="Tell me when it opens" />
                  </div>
                </div>
              ) : variantOut || soldOut ? (
                <NotifyForm key={variant?.id} target={{ alert_type: "back_in_stock", product_id: product.id, variant_id: variant?.id }} label="Email me when it is back" />
              ) : (
                <>
                  <button disabled={busy} onClick={() => add()} className="btn-luxury w-full">
                    Add to bag
                  </button>
                  <button disabled={busy} onClick={() => add("/checkout")} className="btn-outline-luxury w-full">
                    Buy now
                  </button>
                </>
              )}
            </div>

            <div className="mt-8 border-t border-beige">
              <Detail title="Fabric">{product.fabric_details}</Detail>
              <Detail title="Care">{product.care_instructions}</Detail>
              <Detail title="Delivery and returns">
                Delivery is free over a set amount, and you can return or exchange what you buy.{" "}
                <Link to="/shipping-returns" className="underline underline-offset-4">See costs and dates</Link>
              </Detail>
            </div>
            <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
              <Link to={`/stylist?ask=${encodeURIComponent(`What goes with the ${product.name}?`)}`} className="link-line">Ask what goes with it</Link>
              <Link to={`/outfit-builder?pieces=${product.id}`} className="link-line">Build an outfit around it</Link>
              {product.outfit_slot !== "accessory" && <Link to={`/try-on?product=${product.id}`} className="link-line">Try it on</Link>}
            </p>
          </div>
        </div>

        {complete_the_look.length > 0 && (
          <section className="pt-20">
            <SectionHead title="Complete the look" linkTo={`/outfit-builder?pieces=${[product, ...complete_the_look].map((p) => p.id).join(",")}`} linkLabel="Open in the outfit builder" />
            <ProductGrid products={complete_the_look} />
          </section>
        )}
        <div className="pt-16">
          <Reviews product={product} onChange={reload} />
        </div>
        {related_products.length > 0 && (
          <section className="border-t border-beige pt-14">
            <SectionHead title={`More ${product.category_name.toLowerCase()}`} />
            <ProductGrid products={related_products} />
          </section>
        )}
      </div>

      <SizeRecommenderModal open={finderOpen} onClose={() => setFinderOpen(false)} productId={product.id} onSelectSize={setSize} />
      <Modal open={guideOpen} onClose={() => setGuideOpen(false)} title="Size guide" maxWidth="max-w-2xl">
        {product.size_chart && <SizeTable rows={product.size_chart} highlight={size} />}
        {product.size_chart_notes && <p className="mt-5">{product.size_chart_notes}</p>}
      </Modal>
    </>
  );
};

const Detail: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) =>
  children ? (
    <details className="group border-b border-beige">
      <summary className="flex cursor-pointer items-center justify-between py-4">
        {title}
        <Plus className="h-4 w-4 transition-transform duration-300 group-open:rotate-45" strokeWidth={1.5} />
      </summary>
      <div className="pb-5 leading-relaxed text-charcoal">{children}</div>
    </details>
  ) : null;
