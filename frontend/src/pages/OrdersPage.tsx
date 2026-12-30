import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Check, Package } from "lucide-react";
import { api, downloadFile, mediaUrl } from "../lib/api";
import { formatDate, formatINR, plural, statusLabel } from "../lib/format";
import { useAction, useApi, useTitle } from "../lib/hooks";
import type { Order } from "../types";
import { AddressLines } from "../components/commerce/AddressForm";
import { Totals } from "../components/commerce/Totals";
import { EmptyState, ErrorState } from "../components/ui/EmptyState";
import { SelectField, TextArea } from "../components/ui/Field";
import { Modal } from "../components/ui/Modal";
import { PageHead } from "../components/ui/Section";
import { PageLoader } from "../components/ui/Skeleton";

const STAGES: [string, string][] = [
  ["confirmed", "Confirmed"],
  ["processing", "Being prepared"],
  ["packed", "Packed"],
  ["shipped", "Shipped"],
  ["out_for_delivery", "Out for delivery"],
  ["delivered", "Delivered"],
];
const REFUND: Record<string, string> = {
  initiated: "being sent",
  processing: "being sent",
  processed: "paid",
  manual: "being arranged by bank transfer",
  failed: "delayed, and we are looking into it",
};
const REASONS = ["The size is wrong", "The colour or fabric is not what I expected", "It arrived damaged or faulty", "I received the wrong piece", "I changed my mind"];

export const OrdersPage: React.FC = () => {
  const [params] = useSearchParams();
  const id = params.get("order");
  return id ? <OrderDetail key={id} id={id} /> : <OrderList />;
};

const OrderList: React.FC = () => {
  useTitle("Your orders");
  const { data: orders, error, reload } = useApi<Order[]>("/orders");
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!orders) return <PageLoader />;
  if (!orders.length) return <EmptyState icon={<Package />} title="No orders yet" description="When you buy something, you can follow it here." actionLabel="Shop new arrivals" actionTo="/shop?category=new-arrivals" />;
  return (
    <div className="page">
      <PageHead title="Your orders" />
      <ul className="border-t border-beige">
        {orders.map((o) => (
          <li key={o.id} className="border-b border-beige">
            <Link to={`/orders?order=${o.id}`} className="group flex flex-wrap items-center gap-x-8 gap-y-4 py-6">
              <span className="flex gap-1.5">
                {o.items.slice(0, 3).map((i) => (
                  <img key={i.id} src={mediaUrl(i.image_url)} alt="" className="h-24 w-[4.5rem] object-cover" />
                ))}
              </span>
              <span className="min-w-[12rem] flex-1">
                <span className="block text-lg">{statusLabel(o.status)}</span>
                <span className="block text-taupe">
                  {o.order_number}, {formatDate(o.created_at)}
                </span>
              </span>
              <span className="text-right">
                <span className="block tabular-nums">{formatINR(o.total_amount)}</span>
                <span className="block text-sm text-taupe">{plural(o.items.reduce((n, i) => n + i.quantity, 0), "piece")}</span>
              </span>
              <span className="link-line text-sm font-medium max-sm:hidden">See details</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
};

const OrderDetail: React.FC<{ id: string }> = ({ id }) => {
  const { data: order, error, reload } = useApi<Order>(`/orders/${id}`);
  const [dialog, setDialog] = useState<"cancel" | "return" | null>(null);
  const [reason, setReason] = useState("");
  const { busy, run } = useAction();
  useTitle(order ? `Order ${order.order_number}` : "Your order");
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!order) return <PageLoader />;

  const cancellable = ["pending_payment", "confirmed", "processing"].includes(order.status);

  return (
    <div className="page">
      <Link to="/orders" className="mt-8 inline-flex items-center gap-2 text-[15px] hover:text-gold-dark">
        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> All orders
      </Link>
      <PageHead title={statusLabel(order.status)}>
        Order {order.order_number}, placed {formatDate(order.created_at, true)}
        {order.tracking_number && (
          <span className="block text-obsidian">
            Tracking number <strong className="font-medium">{order.tracking_number}</strong>
          </span>
        )}
      </PageHead>

      <Timeline order={order} />

      {(order.refunds.length > 0 || order.return_requests.length > 0 || order.cancelled_reason) && (
        <section className="mt-10 space-y-3 bg-cream p-6">
          {order.cancelled_reason && <p>Cancelled: {order.cancelled_reason}</p>}
          {order.return_requests.map((r) => (
            <p key={r.id}>
              {statusLabel(r.request_type)} request, {formatDate(r.created_at)}: <strong className="font-medium">{statusLabel(r.status)}</strong>. {r.reason}.
              {r.admin_note && <span className="block text-taupe">{r.admin_note}</span>}
            </p>
          ))}
          {order.refunds.map((r) => (
            <p key={r.id}>
              Refund of <strong className="font-medium">{formatINR(r.amount)}</strong>: {REFUND[r.status] ?? statusLabel(r.status).toLowerCase()}.
            </p>
          ))}
        </section>
      )}

      <div className="mt-12 grid gap-12 lg:grid-cols-[1.6fr_1fr] lg:gap-20">
        <ul className="border-t border-beige">
          {order.items.map((i) => (
            <li key={i.id} className="flex gap-5 border-b border-beige py-5">
              <img src={mediaUrl(i.image_url)} alt="" className="h-32 w-24 object-cover" />
              <div className="flex-1">
                <p className="text-lg">{i.product_id ? <Link to={`/product/${i.product_id}`} className="hover:text-gold-dark">{i.product_name}</Link> : i.product_name}</p>
                <p className="text-taupe">
                  {i.color}, {i.size}
                  {i.quantity > 1 && `, ${i.quantity} pieces`}
                </p>
                {order.status === "delivered" && i.product_id && (
                  <Link to={`/product/${i.product_id}#reviews`} className="mt-3 inline-block text-sm underline underline-offset-4">
                    Review it
                  </Link>
                )}
              </div>
              <span className="tabular-nums">{formatINR(i.line_total)}</span>
            </li>
          ))}
        </ul>

        <aside className="space-y-8">
          <Totals amounts={order} total={order.total_amount} />
          <p className="text-taupe">
            {order.payment_method === "cod" ? "Cash on delivery" : "Paid online"}: {statusLabel(order.payment_status).toLowerCase()}
          </p>
          <div>
            <h2 className="mb-2 text-xl">Delivery address</h2>
            <AddressLines address={order.shipping_address} />
          </div>
          <div className="flex flex-col gap-3">
            {order.status === "pending_payment" && (
              <Link to={`/payment-result?order=${order.id}`} className="btn-luxury">
                Complete the payment
              </Link>
            )}
            {order.status !== "pending_payment" && (
              <button disabled={busy} onClick={() => run(() => downloadFile(`/orders/${order.id}/invoice`, `LUXORA-${order.order_number}.html`))} className="btn-outline-luxury">
                Download invoice
              </button>
            )}
            {order.status === "delivered" && (
              <button onClick={() => setDialog("return")} className="btn-outline-luxury">
                Return or exchange
              </button>
            )}
            {cancellable && (
              <button onClick={() => setDialog("cancel")} className="py-2 underline underline-offset-4">
                Cancel this order
              </button>
            )}
          </div>
        </aside>
      </div>

      <Modal open={dialog === "cancel"} onClose={() => setDialog(null)} title="Cancel this order?">
        <p className="mb-5">{order.payment_status === "paid" ? `We will refund ${formatINR(order.total_amount)} to the way you paid.` : "You have not been charged."} This cannot be undone.</p>
        <TextArea label="Reason (optional)" rows={2} maxLength={400} value={reason} onChange={(e) => setReason(e.target.value)} />
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api.post(`/orders/${order.id}/cancel`, { reason });
                setDialog(null);
                reload();
              }, "Order cancelled.")
            }
            className="btn-luxury"
          >
            Cancel the order
          </button>
          <button onClick={() => setDialog(null)} className="btn-outline-luxury">
            Keep it
          </button>
        </div>
      </Modal>
      <Modal open={dialog === "return"} onClose={() => setDialog(null)} title="Return or exchange">
        <ReturnForm
          order={order}
          onDone={() => {
            setDialog(null);
            reload();
          }}
        />
      </Modal>
    </div>
  );
};

const Timeline: React.FC<{ order: Order }> = ({ order }) => {
  const at = (status: string) => [...order.status_history].reverse().find((h) => h.status === status);
  const reached = STAGES.reduce((last, [key], i) => (at(key) ? i : last), -1);
  const ended = ["cancelled", "refunded"].includes(order.status);
  const extra = order.status_history.filter((h) => h.status !== "placed" && !STAGES.some(([key]) => key === h.status));

  return (
    <section aria-label="Order progress">
      <ol data-testid="timeline" className={`grid gap-0 sm:grid-cols-6 ${ended ? "opacity-60" : ""}`}>
        {STAGES.map(([key, label], i) => {
          const done = i <= reached;
          const entry = at(key);
          return (
            <li key={key} aria-current={i === reached ? "step" : undefined} className="relative flex gap-4 pb-6 sm:block sm:pb-0 sm:pr-3">
              <span aria-hidden className={`absolute left-[0.6875rem] top-6 h-full w-px sm:left-6 sm:top-[0.6875rem] sm:h-px sm:w-full ${i === STAGES.length - 1 ? "hidden" : i < reached ? "bg-obsidian" : "bg-sand"}`} />
              <span className={`relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${done ? "border-obsidian bg-obsidian text-ivory" : "border-sand bg-ivory"}`}>{done && <Check className="h-3.5 w-3.5" />}</span>
              <span className="sm:mt-3 sm:block">
                <span className={`block ${done ? "" : "text-taupe"}`}>{label}</span>
                {entry && <span className="block text-sm text-taupe">{formatDate(entry.at, true)}</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {extra.length > 0 && (
        <ul className="mt-8 space-y-2 border-l border-sand pl-5">
          {extra.map((h, i) => (
            <li key={i}>
              {statusLabel(h.status)} <span className="text-taupe">{formatDate(h.at, true)}</span>
              {h.note && <span className="block text-sm text-taupe">{h.note}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

const ReturnForm: React.FC<{ order: Order; onDone: () => void }> = ({ order, onDone }) => {
  const [type, setType] = useState<"return" | "exchange">("return");
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState("");
  const [itemId, setItemId] = useState(order.items[0].id);
  const [variantId, setVariantId] = useState("");
  const { busy, run } = useAction();
  const { data: options } = useApi<{ id: string; size: string; color: string }[]>(type === "exchange" ? `/orders/${order.id}/exchange-options/${itemId}` : null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api.post(`/orders/${order.id}/returns`, { request_type: type, reason, details, ...(type === "exchange" ? { item_id: itemId, variant_id: variantId } : {}) });
      onDone();
    }, "Request sent. We will reply with the next step.");
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <div role="group" aria-label="What would you like to do?" className="flex gap-2">
        {(["return", "exchange"] as const).map((t) => (
          <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)} className="chip flex-1 justify-center">
            {t === "return" ? "Return for a refund" : "Exchange a piece"}
          </button>
        ))}
      </div>
      {type === "return" ? (
        <p className="text-taupe">A return covers the whole order. If you only want another size or colour, choose an exchange.</p>
      ) : (
        <>
          <SelectField
            label="Which piece?"
            value={itemId}
            onChange={(e) => {
              setItemId(e.target.value);
              setVariantId("");
            }}
          >
            {order.items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.product_name} ({i.color}, {i.size})
              </option>
            ))}
          </SelectField>
          {options && !options.length ? (
            <p className="text-clay">Every other size and colour of this piece is out of stock. You can return the order instead.</p>
          ) : (
            <SelectField label="Swap it for" required value={variantId} onChange={(e) => setVariantId(e.target.value)}>
              <option value="">Choose a size and colour</option>
              {options?.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.size}, {v.color}
                </option>
              ))}
            </SelectField>
          )}
        </>
      )}
      <SelectField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}>
        {REASONS.map((r) => (
          <option key={r}>{r}</option>
        ))}
      </SelectField>
      <TextArea label="More detail (optional)" rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
      <button disabled={busy || (type === "exchange" && !variantId)} className="btn-luxury w-full">
        Send the request
      </button>
    </form>
  );
};
