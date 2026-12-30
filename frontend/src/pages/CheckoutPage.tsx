import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShoppingBag } from "lucide-react";
import { api, errorMessage, mediaUrl } from "../lib/api";
import { formatCount, formatINR } from "../lib/format";
import { useApi, useTitle } from "../lib/hooks";
import { payWithRazorpay, type RazorpayDetails } from "../lib/razorpay";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useToast } from "../context/ToastContext";
import type { Address, CartSummary, Order } from "../types";
import { AddressForm, AddressLines } from "../components/commerce/AddressForm";
import { CouponForm } from "../components/commerce/CouponForm";
import { Totals } from "../components/commerce/Totals";
import { EmptyState, ErrorState } from "../components/ui/EmptyState";
import { TextArea, TextField } from "../components/ui/Field";
import { PageHead } from "../components/ui/Section";
import { PageLoader } from "../components/ui/Skeleton";

type Delivery = "standard" | "express";
type Method = "razorpay" | "cod";
interface Config {
  razorpay_configured: boolean;
  cod_enabled: boolean;
}

const Option: React.FC<{ name: string; checked: boolean; onChange: () => void; children: React.ReactNode; aside?: React.ReactNode; disabled?: boolean }> = ({ name, checked, onChange, children, aside, disabled }) => (
  <label className={`flex items-start gap-4 border p-4 transition-colors sm:p-5 ${checked ? "border-obsidian ring-1 ring-obsidian" : "border-sand"} ${disabled ? "opacity-50" : "cursor-pointer hover:border-obsidian"}`}>
    <input type="radio" name={name} checked={checked} onChange={onChange} disabled={disabled} className="mt-1 h-4 w-4 shrink-0 accent-obsidian" />
    <span className="flex-1">{children}</span>
    {aside}
  </label>
);

export const CheckoutPage: React.FC = () => {
  useTitle("Checkout");
  const { user, refreshUser } = useAuth();
  const { refreshCart, cart } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const { data: config } = useApi<Config>("/orders/config");
  const { data: addresses, error: addressError, reload: reloadAddresses } = useApi<Address[]>("/users/addresses");

  const [addressId, setAddressId] = useState("");
  const [adding, setAdding] = useState(false);
  const [delivery, setDelivery] = useState<Delivery>("standard");
  const [method, setMethod] = useState<Method>("razorpay");
  const [points, setPoints] = useState("");
  const [notes, setNotes] = useState("");
  const [quotes, setQuotes] = useState<Record<Delivery, CartSummary> | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const [quoting, setQuoting] = useState(true);
  const [placing, setPlacing] = useState(false);
  const redeem = Math.max(0, Math.floor(Number(points) || 0));

  useEffect(() => {
    // Only pick a default. A new address is chosen before the reloaded list contains it.
    if (addresses?.length && !addressId) setAddressId(addresses[0].id);
  }, [addresses, addressId]);

  useEffect(() => {
    if (config && !config.razorpay_configured && config.cod_enabled) setMethod("cod");
  }, [config]);

  // Both options are priced by the server, so the choice shows what each one really costs.
  const requote = useCallback(async () => {
    setQuoting(true);
    try {
      const quote = (delivery_option: Delivery) => api.post<CartSummary>("/orders/quote", { delivery_option, redeem_points: redeem });
      const [standard, express] = await Promise.all([quote("standard"), quote("express")]);
      setQuotes({ standard, express });
      setQuoteError("");
    } catch (err) {
      setQuoteError(errorMessage(err));
    } finally {
      setQuoting(false);
    }
  }, [redeem]);

  useEffect(() => {
    const id = setTimeout(requote, 250);
    return () => clearTimeout(id);
  }, [requote, cart.item_count, cart.coupon_code]);

  if (quoteError && !quotes) return <ErrorState message={quoteError} onRetry={requote} />;
  if (addressError) return <ErrorState message={addressError} onRetry={reloadAddresses} />;
  if (!quotes || !addresses || !config) return <PageLoader />;
  const quote = quotes[delivery];
  if (!quote.items.length && !placing) {
    return <EmptyState icon={<ShoppingBag />} title="Your bag is empty" description="Add a piece, then come back to check out." actionLabel="Go to the shop" actionTo="/shop" />;
  }

  const showForm = adding || !addresses.length;
  const canPay = method === "cod" ? config.cod_enabled : config.razorpay_configured;

  const place = async () => {
    if (showForm || !addressId) return showToast("Save a delivery address first.", "info");
    setPlacing(true);
    try {
      const { order, razorpay } = await api.post<{ order: Order; razorpay: RazorpayDetails | null }>("/orders/checkout", {
        address_id: addressId,
        delivery_option: delivery,
        payment_method: method,
        redeem_points: quote.points_used,
        notes,
      });
      if (razorpay) {
        // The order exists from here on, so whatever happens next continues on the result page.
        await payWithRazorpay(order.id, order.order_number, razorpay, user).catch((err) => showToast(errorMessage(err), "error"));
      }
      navigate(`/payment-result?order=${order.id}`, { replace: true });
      refreshCart();
      refreshUser();
    } catch (err) {
      showToast(errorMessage(err), "error");
      await Promise.all([requote(), refreshCart()]);
      setPlacing(false);
    }
  };

  return (
    <div className="page">
      <PageHead title="Checkout" />
      <div className="grid gap-12 lg:grid-cols-[1.5fr_1fr] lg:gap-20">
        <div className="space-y-12">
          <section>
            <h2 className="mb-5 text-2xl">Where should it go?</h2>
            {showForm ? (
              <AddressForm
                onCancel={addresses.length ? () => setAdding(false) : undefined}
                onSaved={(id) => {
                  setAdding(false);
                  setAddressId(id);
                  reloadAddresses();
                }}
              />
            ) : (
              <div className="space-y-3">
                {addresses.map((a) => (
                  <Option key={a.id} name="address" checked={a.id === addressId} onChange={() => setAddressId(a.id)} aside={<span className="text-sm text-taupe">{a.label}</span>}>
                    <AddressLines address={a} />
                  </Option>
                ))}
                <button onClick={() => setAdding(true)} className="link-line mt-2 text-[15px]">
                  Use another address
                </button>
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-5 text-2xl">How fast?</h2>
            <div className="space-y-3">
              {(["standard", "express"] as const).map((d) => (
                <Option key={d} name="delivery" checked={delivery === d} onChange={() => setDelivery(d)} aside={<span className="tabular-nums">{quotes[d].shipping_amount ? formatINR(quotes[d].shipping_amount) : "Free"}</span>}>
                  {d === "standard" ? "Standard delivery" : "Express delivery"}
                  <span className="block text-sm text-taupe">{d === "standard" ? "Our usual service" : "Sent ahead of standard orders"}</span>
                </Option>
              ))}
            </div>
          </section>

          <section>
            <h2 className="mb-5 text-2xl">How would you like to pay?</h2>
            <div className="space-y-3">
              <Option name="payment" checked={method === "razorpay"} disabled={!config.razorpay_configured} onChange={() => setMethod("razorpay")}>
                Pay online
                <span className="block text-sm text-taupe">
                  {config.razorpay_configured ? "UPI, debit card, credit card or net banking, through Razorpay" : "Online payment is not available right now."}
                </span>
              </Option>
              {config.cod_enabled && (
                <Option name="payment" checked={method === "cod"} onChange={() => setMethod("cod")}>
                  Cash on delivery
                  <span className="block text-sm text-taupe">Pay {formatINR(quote.total)} when it arrives</span>
                </Option>
              )}
            </div>
            {import.meta.env.DEV && !config.razorpay_configured && (
              <p className="mt-3 border border-dashed border-sand p-4 text-sm text-taupe">Development only: add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET (test keys work) to backend/.env to switch online payment on.</p>
            )}
          </section>

          <TextArea label="Anything we should know? (optional)" rows={2} maxLength={500} placeholder="A gift, a gate code, a good time to call" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <aside className="space-y-6 bg-cream p-5 sm:p-8 lg:sticky lg:top-28 lg:self-start">
          <h2 className="text-2xl">Your order</h2>
          <ul className="space-y-4">
            {quote.items.map((i) => (
              <li key={i.id} className="flex gap-4">
                <img src={mediaUrl(i.image_url)} alt="" className="h-20 w-[3.75rem] object-cover" />
                <span className="flex-1">
                  {i.name}
                  <span className="block text-sm text-taupe">
                    {i.color}, {i.size}
                    {i.quantity > 1 && `, ${i.quantity} pieces`}
                  </span>
                  <span className="block text-sm text-taupe">GST {Number((i.gst_rate * 100).toFixed(2))}%</span>
                </span>
                <span className="tabular-nums">{formatINR(i.line_total)}</span>
              </li>
            ))}
          </ul>
          <CouponForm onChange={requote} />
          {quote.max_redeemable_points > 0 && (
            <TextField
              label="Spend points"
              type="number"
              min={0}
              max={quote.max_redeemable_points}
              inputMode="numeric"
              placeholder="0"
              hint={`Up to ${formatCount(quote.max_redeemable_points)} on this order. Each point takes ₹1 off.`}
              value={points}
              onChange={(e) => setPoints(e.target.value)}
            />
          )}
          <div className={quoting ? "opacity-50" : ""} aria-busy={quoting}>
            <Totals amounts={quote} total={quote.total} />
          </div>
          {quoteError && <p role="alert" className="text-sm text-clay">{quoteError}</p>}
          <button onClick={place} disabled={placing || quoting || !canPay} className="btn-luxury w-full">
            {placing ? "Placing your order…" : method === "cod" ? "Place order" : `Pay ${formatINR(quote.total)}`}
          </button>
          <p className="text-sm text-taupe">
            By ordering you accept our <Link to="/terms" className="underline">terms</Link>.
          </p>
        </aside>
      </div>
    </div>
  );
};
