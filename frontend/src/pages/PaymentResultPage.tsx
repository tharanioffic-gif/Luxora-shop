import React, { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, errorMessage } from "../lib/api";
import { formatINR } from "../lib/format";
import { useAction, useTitle } from "../lib/hooks";
import { payWithRazorpay, type RazorpayDetails } from "../lib/razorpay";
import { useAuth } from "../context/AuthContext";
import type { Order } from "../types";
import { AddressLines } from "../components/commerce/AddressForm";
import { EmptyState, ErrorState } from "../components/ui/EmptyState";
import { PageLoader } from "../components/ui/Skeleton";

/** How long to wait for a late payment confirmation before offering to pay again. */
const CHECKS = 6;

export const PaymentResultPage: React.FC = () => {
  const [params] = useSearchParams();
  const id = params.get("order");
  const { user } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [checks, setChecks] = useState(0);
  const { busy, run } = useAction();

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setOrder(await api.get<Order>(`/orders/${id}`));
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
    setChecks((n) => n + 1);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const waiting = order?.status === "pending_payment" && checks < CHECKS;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(load, 2500);
    return () => clearTimeout(timer);
  }, [waiting, checks, load]);

  useTitle(order && !waiting ? (order.status === "pending_payment" || order.status === "cancelled" ? "Payment not completed" : "Order confirmed") : "Your order");

  if (!id) return <EmptyState title="No order to show" description="Your orders are listed in your account." actionLabel="Your orders" actionTo="/orders" />;
  if (error && !order) return <ErrorState message={error} onRetry={load} />;
  if (!order) return <PageLoader />;
  if (waiting) {
    return (
      <div role="status" className="page flex min-h-[60vh] flex-col items-center justify-center text-center">
        <h1 className="text-4xl">Checking your payment</h1>
        <p className="mt-3 max-w-md text-taupe">This can take a few seconds. Order {order.order_number} is saved.</p>
        <span className="shimmer mt-8 h-0.5 w-40" />
      </div>
    );
  }

  if (order.status === "pending_payment" || order.status === "cancelled") {
    const cancelled = order.status === "cancelled";
    const payAgain = () =>
      run(async () => {
        const { razorpay } = await api.post<{ razorpay: RazorpayDetails }>(`/orders/${order.id}/pay`);
        await payWithRazorpay(order.id, order.order_number, razorpay, user);
        setChecks(0);
        await load();
      });
    return (
      <EmptyState
        title={cancelled ? "This order was cancelled" : "The payment did not go through"}
        description={
          cancelled
            ? "Nothing will be sent. If money left your account, it is on its way back to you."
            : `Order ${order.order_number} for ${formatINR(order.total_amount)} is waiting for payment. We are holding your pieces for a short time.`
        }
      >
        <div className="flex flex-wrap justify-center gap-3">
          {!cancelled && (
            <button disabled={busy} onClick={payAgain} className="btn-luxury">
              Try the payment again
            </button>
          )}
          <Link to={`/orders?order=${order.id}`} className="btn-outline-luxury">
            See the order
          </Link>
        </div>
      </EmptyState>
    );
  }

  return (
    <div className="page max-w-3xl py-16 sm:py-24">
      <h1 className="text-4xl sm:text-6xl">Thank you. It’s yours.</h1>
      <p className="mt-5 text-lg text-charcoal">
        Order <strong className="font-medium">{order.order_number}</strong> is confirmed.{" "}
        {order.payment_method === "cod" ? `Have ${formatINR(order.total_amount)} ready when it arrives.` : `We received your payment of ${formatINR(order.total_amount)}.`}
      </p>
      <div className="mt-10 grid gap-8 border-y border-beige py-8 sm:grid-cols-2">
        <div>
          <h2 className="mb-3 text-xl">On its way to</h2>
          <AddressLines address={order.shipping_address} />
        </div>
        <div>
          <h2 className="mb-3 text-xl">In the box</h2>
          <ul>
            {order.items.map((i) => (
              <li key={i.id}>
                {i.product_name}{" "}
                <span className="text-taupe">
                  {i.color}, {i.size}
                  {i.quantity > 1 && ` × ${i.quantity}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {order.loyalty_points_earned > 0 && <p className="mt-6 text-taupe">You will earn {order.loyalty_points_earned} points when it is delivered.</p>}
      <div className="mt-8 flex flex-wrap gap-3">
        <Link to={`/orders?order=${order.id}`} className="btn-luxury">
          Track this order
        </Link>
        <Link to="/shop" className="btn-outline-luxury">
          Keep shopping
        </Link>
      </div>
    </div>
  );
};
