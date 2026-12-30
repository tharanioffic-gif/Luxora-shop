import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import { Minus, Plus, ShoppingBag } from "lucide-react";
import { mediaUrl } from "../lib/api";
import { formatINR, plural } from "../lib/format";
import { useTitle } from "../lib/hooks";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { CouponForm } from "../components/commerce/CouponForm";
import { Totals } from "../components/commerce/Totals";
import { EmptyState, ErrorState } from "../components/ui/EmptyState";
import { PageHead } from "../components/ui/Section";
import { PageLoader } from "../components/ui/Skeleton";

export const CartPage: React.FC = () => {
  useTitle("Your bag");
  const { user, loading: authLoading } = useAuth();
  const { cart, loading, error, refreshCart, updateQty, removeItem } = useCart();
  useEffect(() => {
    refreshCart(); // prices and stock may have moved since the last visit
  }, [refreshCart]);

  if (authLoading || (loading && !cart.items.length)) return <PageLoader />;
  if (error && !cart.items.length) return <ErrorState message={error} onRetry={refreshCart} />;
  if (!cart.items.length) {
    return (
      <EmptyState icon={<ShoppingBag />} title="Your bag is empty" description={user ? "Pieces you add will wait for you here, on any device." : "Sign in to see pieces you added before."} actionLabel="Shop new arrivals" actionTo="/shop?category=new-arrivals">
        {!user && (
          <Link to="/login" state={{ from: "/cart" }} className="btn-outline-luxury ml-3">
            Sign in
          </Link>
        )}
      </EmptyState>
    );
  }

  const blocked = cart.items.some((i) => !i.in_stock);
  const progress = Math.min(100, (cart.subtotal / (cart.subtotal + cart.amount_to_free_shipping)) * 100);

  return (
    <div className="page">
      <PageHead title="Your bag">{plural(cart.item_count, "piece")}</PageHead>
      <div className="grid gap-12 lg:grid-cols-[1.7fr_1fr] lg:gap-20">
        <div>
          <div className="mb-6">
            <p className="mb-2">{cart.free_shipping_eligible ? "Standard delivery is free on this order." : `Add ${formatINR(cart.amount_to_free_shipping)} more for free standard delivery.`}</p>
            <div className="h-0.5 bg-beige">
              <div className="h-full bg-gold-dark transition-[width] duration-700" style={{ width: `${cart.free_shipping_eligible ? 100 : progress}%` }} />
            </div>
          </div>
          <ul className="border-t border-beige">
            {cart.items.map((item) => (
              <li key={item.id} data-testid="cart-item" className="grid grid-cols-[6rem_1fr] gap-4 border-b border-beige py-6 sm:grid-cols-[8.5rem_1fr] sm:gap-7">
                <Link to={`/product/${item.slug}`} tabIndex={-1} aria-hidden>
                  <img src={mediaUrl(item.image_url)} alt="" className="aspect-[3/4] w-full object-cover" />
                </Link>
                <div className="flex flex-col">
                  <div className="flex flex-wrap justify-between gap-x-6">
                    <h2 className="font-sans text-lg tracking-normal">
                      <Link to={`/product/${item.slug}`} className="hover:text-gold-dark">
                        {item.name}
                      </Link>
                    </h2>
                    <span className="tabular-nums">{formatINR(item.line_total)}</span>
                  </div>
                  <p className="mt-1 text-taupe">
                    {item.color}, {item.size}
                  </p>
                  {item.quantity > 1 && <p className="text-sm text-taupe">{formatINR(item.unit_price)} each</p>}
                  {!item.in_stock && (
                    <p role="alert" className="mt-2 text-sm text-clay">
                      {item.available_stock > 0 ? `Only ${item.available_stock} left. Lower the quantity to continue.` : "This has sold out. Remove it to continue."}
                    </p>
                  )}
                  <div className="mt-auto flex items-center justify-between pt-4">
                    <div className="flex items-center border border-sand">
                      <button onClick={() => updateQty(item.id, item.quantity - 1)} disabled={item.quantity <= 1} aria-label={`One less ${item.name}`} className="p-3 disabled:opacity-30">
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span aria-label="Quantity" className="min-w-[1.75rem] text-center tabular-nums">
                        {item.quantity}
                      </span>
                      <button onClick={() => updateQty(item.id, item.quantity + 1)} disabled={item.quantity >= item.available_stock} aria-label={`One more ${item.name}`} className="p-3 disabled:opacity-30">
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <button onClick={() => removeItem(item.id)} aria-label={`Remove ${item.name}`} className="text-sm underline underline-offset-4">
                      Remove
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-28 lg:self-start">
          <h2 className="text-2xl">Summary</h2>
          <CouponForm />
          <Totals amounts={cart} total={cart.total} />
          {blocked ? (
            <button disabled className="btn-luxury w-full">
              Check out
            </button>
          ) : (
            <Link to="/checkout" className="btn-luxury w-full">
              Check out
            </Link>
          )}
          <p className="text-sm text-taupe">Choose express delivery and spend points in the next step.</p>
        </aside>
      </div>
    </div>
  );
};
