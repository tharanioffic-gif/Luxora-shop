import React, { useState } from "react";
import { api, downloadFile } from "../../lib/api";
import { formatDate, formatINR, statusLabel } from "../../lib/format";
import { useAction, useApi } from "../../lib/hooks";
import type { Order } from "../../types";
import { AddressLines } from "../../components/commerce/AddressForm";
import { Totals } from "../../components/commerce/Totals";
import { ErrorState } from "../../components/ui/EmptyState";
import { SelectField, TextField } from "../../components/ui/Field";
import { Modal } from "../../components/ui/Modal";
import { PageLoader } from "../../components/ui/Skeleton";
import { AdminHead, Panel, SearchBox, Status, Table, TextButton } from "./ui";

const NEXT: Record<string, string[]> = {
  pending_payment: ["cancelled"],
  confirmed: ["processing", "packed", "shipped", "cancelled"],
  processing: ["packed", "shipped", "cancelled"],
  packed: ["shipped", "cancelled"],
  shipped: ["out_for_delivery", "delivered"],
  out_for_delivery: ["delivered"],
};
const STATUSES = ["pending_payment", "confirmed", "processing", "packed", "shipped", "out_for_delivery", "delivered", "cancelled", "return_requested", "refunded"];

export const AdminOrdersPage: React.FC = () => {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const { data, error, reload } = useApi<Order[]>(`/admin/orders?q=${encodeURIComponent(q)}&status_filter=${status}`);
  const [openId, setOpenId] = useState<string | null>(null);
  const { busy, run } = useAction();
  const order = data?.find((o) => o.id === openId) ?? null;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <>
      <AdminHead title="Orders">
        <SearchBox label="Order number, name or email" onSearch={setQ} />
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="border border-sand bg-white px-3 py-2.5 text-[15px]">
          <option value="">Every status</option>
          {STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </select>
        <button disabled={busy} onClick={() => run(() => downloadFile("/admin/reports/orders.csv", "luxora-orders.csv"))} className="btn-outline-luxury btn-small">Download CSV</button>
      </AdminHead>
      <Panel>
        {!data ? <PageLoader /> : (
          <Table rows={data} rowKey={(o) => o.id} empty="No orders match." columns={[
            { head: "Order", cell: (o) => <TextButton onClick={() => setOpenId(o.id)}>{o.order_number}</TextButton> },
            { head: "Placed", cell: (o) => <span className="whitespace-nowrap">{formatDate(o.created_at)}</span> },
            { head: "Customer", cell: (o) => <>{o.customer?.name}<span className="block text-taupe">{o.customer?.email}</span></> },
            { head: "Payment", cell: (o) => <>{o.payment_method === "cod" ? "Cash" : "Online"}<span className="block text-taupe">{statusLabel(o.payment_status)}</span></> },
            { head: "Total", right: true, cell: (o) => formatINR(o.total_amount) },
            { head: "Status", cell: (o) => <Status value={o.status} /> },
          ]} />
        )}
        {data?.length === 200 && <p className="pt-4 text-sm text-taupe">Showing the latest 200. Search to find older orders.</p>}
      </Panel>
      <Modal open={!!order} onClose={() => setOpenId(null)} title={order?.order_number ?? ""} maxWidth="max-w-4xl">
        {order && <OrderPanel key={order.id + order.status} order={order} onChanged={reload} />}
      </Modal>
    </>
  );
};

const OrderPanel: React.FC<{ order: Order; onChanged: () => void }> = ({ order, onChanged }) => {
  const next = NEXT[order.status] ?? [];
  const [status, setStatus] = useState(next[0] ?? "");
  const [tracking, setTracking] = useState(order.tracking_number ?? "");
  const [note, setNote] = useState("");
  const { busy, run } = useAction();
  const cancelling = status === "cancelled";
  return (
    <div className="grid gap-8 md:grid-cols-[1.4fr_1fr]">
      <div>
        <Status value={order.status} />
        <ul className="my-5 border-t border-beige">
          {order.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-4 border-b border-beige py-3">
              <span>{i.product_name}<span className="block text-sm text-taupe">{i.color}, {i.size}, {i.sku}, quantity {i.quantity}</span></span>
              <span className="tabular-nums">{formatINR(i.line_total)}</span>
            </li>
          ))}
        </ul>
        <Totals amounts={order} total={order.total_amount} />
        {next.length > 0 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await api.put(`/admin/orders/${order.id}/status`, { status, tracking_number: tracking || null, note });
                onChanged();
              }, "Order updated.");
            }}
            className="mt-8 space-y-4 bg-white p-5"
          >
            <SelectField label="Move to" value={status} onChange={(e) => setStatus(e.target.value)}>
              {next.map((s) => <option key={s} value={s}>{s === "cancelled" ? "Cancelled" : statusLabel(s)}</option>)}
            </SelectField>
            {status === "shipped" && <TextField label="Tracking number" value={tracking} onChange={(e) => setTracking(e.target.value)} />}
            <TextField label={cancelling ? "Reason, shown to the customer" : "Note for the customer (optional)"} required={cancelling} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            {cancelling && <p className="text-sm text-clay">Stock goes back on sale{order.payment_status === "paid" ? ` and ${formatINR(order.total_amount)} is refunded` : ""}. This cannot be undone.</p>}
            <button disabled={busy} className="btn-luxury btn-small">{cancelling ? "Cancel the order" : "Update and tell the customer"}</button>
          </form>
        )}
      </div>
      <div className="space-y-6 text-[15px]">
        <div><h3 className="mb-2 text-lg">Customer</h3>{order.customer?.name}<br />{order.customer?.email}</div>
        <div><h3 className="mb-2 text-lg">{order.delivery_option === "express" ? "Express delivery" : "Standard delivery"}</h3><AddressLines address={order.shipping_address} /></div>
        {order.notes && <div><h3 className="mb-2 text-lg">Customer’s note</h3>{order.notes}</div>}
        <div>
          <h3 className="mb-2 text-lg">History</h3>
          <ul className="space-y-2">{order.status_history.map((h, i) => <li key={i}>{statusLabel(h.status)}<span className="block text-sm text-taupe">{formatDate(h.at, true)}{h.note && `: ${h.note}`}</span></li>)}</ul>
        </div>
      </div>
    </div>
  );
};
