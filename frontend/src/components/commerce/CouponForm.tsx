import React, { useState } from "react";
import { errorMessage } from "../../lib/api";
import { useCart } from "../../context/CartContext";

export const CouponForm: React.FC<{ onChange?: () => void }> = ({ onChange }) => {
  const { cart, applyCoupon, removeCoupon } = useCart();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
      setCode("");
      onChange?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (cart.coupon_code) {
    return (
      <div className="flex items-start justify-between gap-4 bg-cream px-4 py-3">
        <span>
          <strong className="font-medium">{cart.coupon_code}</strong>
          <span className="block text-sm text-taupe">{cart.coupon_message}</span>
        </span>
        <button disabled={busy} onClick={() => run(removeCoupon)} className="text-sm underline underline-offset-4">
          Remove
        </button>
      </div>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => applyCoupon(code.trim()));
      }}
    >
      <div className="flex gap-2">
        <input required minLength={2} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-label="Coupon code" placeholder="Coupon code" className="input-luxury min-w-0 flex-1" />
        <button disabled={busy} className="btn-outline-luxury px-5">
          Apply
        </button>
      </div>
      {(error || cart.coupon_message) && (
        <p role="alert" className="mt-2 text-sm text-clay">
          {error || cart.coupon_message}
        </p>
      )}
    </form>
  );
};
