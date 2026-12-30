import React from "react";
import { formatINR } from "../../lib/format";

interface Amounts {
  subtotal: number;
  discount_amount: number;
  loyalty_discount: number;
  tax_amount: number;
  shipping_amount: number;
  coupon_code?: string | null;
}

export const Totals: React.FC<{ amounts: Amounts; total: number; children?: React.ReactNode }> = ({ amounts: a, total, children }) => {
  const row = (label: string, value: string) => (
    <div className="flex justify-between gap-4">
      <dt className="text-taupe">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
  return (
    <dl className="space-y-2.5">
      {row("Pieces", formatINR(a.subtotal))}
      {a.discount_amount > 0 && row(`Coupon ${a.coupon_code ?? ""}`, `−${formatINR(a.discount_amount)}`)}
      {a.loyalty_discount > 0 && row("Points", `−${formatINR(a.loyalty_discount)}`)}
      {row("GST", formatINR(a.tax_amount))}
      {row("Delivery", a.shipping_amount ? formatINR(a.shipping_amount) : "Free")}
      {children}
      <div className="flex items-baseline justify-between gap-4 border-t border-obsidian pt-4 text-lg font-medium">
        <dt>Total</dt>
        <dd data-testid="total" className="tabular-nums">
          {formatINR(total)}
        </dd>
      </div>
    </dl>
  );
};
