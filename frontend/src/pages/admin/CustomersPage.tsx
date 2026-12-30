import React, { useState } from "react";
import { api } from "../../lib/api";
import { formatCount, formatDate, formatINR, statusLabel } from "../../lib/format";
import { useAction, useApi } from "../../lib/hooks";
import { useAuth } from "../../context/AuthContext";
import type { Order } from "../../types";
import { ErrorState } from "../../components/ui/EmptyState";
import { SelectField, TextField } from "../../components/ui/Field";
import { Modal } from "../../components/ui/Modal";
import { PageLoader, Skeleton } from "../../components/ui/Skeleton";
import { AdminHead, Panel, SearchBox, Status, Table, TextButton } from "./ui";

interface Customer { id: string; email: string; full_name: string; phone: string | null; role: string; is_active: boolean; is_verified: boolean; tier: string; points_balance: number; order_count: number; total_spent: number; created_at: string }

export const CustomersPage: React.FC = () => {
  const [q, setQ] = useState("");
  const { data, error, reload } = useApi<Customer[]>(`/admin/customers?q=${encodeURIComponent(q)}`);
  const [openId, setOpenId] = useState<string | null>(null);
  const customer = data?.find((c) => c.id === openId) ?? null;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <>
      <AdminHead title="Customers"><SearchBox label="Name, email or phone" onSearch={setQ} /></AdminHead>
      <Panel>
        {!data ? <PageLoader /> : (
          <Table rows={data} rowKey={(c) => c.id} empty="Nobody matches." columns={[
            { head: "Name", cell: (c) => <><TextButton onClick={() => setOpenId(c.id)}>{c.full_name}</TextButton><span className="block text-taupe">{c.email}</span></> },
            { head: "Role", cell: (c) => statusLabel(c.role) },
            { head: "Level", cell: (c) => c.tier },
            { head: "Points", right: true, cell: (c) => formatCount(c.points_balance) },
            { head: "Orders", right: true, cell: (c) => c.order_count },
            { head: "Spent", right: true, cell: (c) => formatINR(Math.round(c.total_spent)) },
            { head: "Joined", cell: (c) => <span className="whitespace-nowrap">{formatDate(c.created_at)}</span> },
            { head: "Account", cell: (c) => <Status value={c.is_active ? "active" : "suspended"} /> },
          ]} />
        )}
      </Panel>
      <Modal open={!!customer} onClose={() => setOpenId(null)} title={customer?.full_name ?? ""} maxWidth="max-w-4xl">
        {customer && <CustomerPanel customer={customer} onChanged={reload} />}
      </Modal>
    </>
  );
};

const CustomerPanel: React.FC<{ customer: Customer; onChanged: () => void }> = ({ customer: c, onChanged }) => {
  const { user } = useAuth();
  const { data, reload } = useApi<{ orders: Order[]; points_ledger: { id: string; points: number; balance_after: number; description: string; created_at: string }[] }>(`/admin/customers/${c.id}`);
  const [points, setPoints] = useState("");
  const [why, setWhy] = useState("");
  const { busy, run } = useAction();
  const isSuper = user?.role === "superadmin";
  const mayChange = c.id !== user?.id && (isSuper || c.role === "customer");
  const update = (body: object, message: string) => run(async () => { await api.put(`/admin/customers/${c.id}`, body); onChanged(); }, message);
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <p>{c.email}{c.is_verified ? "" : " (not confirmed)"}<br />{c.phone}</p>
        {mayChange && (
          <div className="flex flex-wrap items-end gap-3">
            {isSuper && (
              <SelectField label="Role" value={c.role} disabled={busy} onChange={(e) => update({ role: e.target.value }, "Role changed. They need to sign in again.")}>
                {["customer", "moderator", "admin", "superadmin"].map((r) => <option key={r} value={r}>{statusLabel(r)}</option>)}
              </SelectField>
            )}
            <button disabled={busy} onClick={() => update({ is_active: !c.is_active }, c.is_active ? "Account suspended." : "Account restored.")} className="btn-outline-luxury">{c.is_active ? "Suspend account" : "Restore account"}</button>
          </div>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api.post(`/admin/customers/${c.id}/loyalty`, { points_delta: Number(points), description: why });
            setPoints("");
            setWhy("");
            reload();
            onChanged();
          }, "Points changed.");
        }}
        className="flex flex-wrap items-end gap-3 bg-cream p-4"
      >
        <TextField className="w-36" label="Add or take points" type="number" required placeholder="-50 or 100" value={points} onChange={(e) => setPoints(e.target.value)} />
        <TextField className="min-w-[12rem] flex-1" label="Reason, shown to the customer" required minLength={3} value={why} onChange={(e) => setWhy(e.target.value)} />
        <button disabled={busy} className="btn-luxury">Apply</button>
      </form>
      {!data ? <Skeleton className="h-40" /> : (
        <div className="grid gap-8 md:grid-cols-2">
          <div>
            <h3 className="mb-2 text-xl">Orders</h3>
            <Table rows={data.orders} rowKey={(o) => o.id} empty="No orders." columns={[
              { head: "Order", cell: (o) => <>{o.order_number}<span className="block text-taupe">{formatDate(o.created_at)}</span></> },
              { head: "Status", cell: (o) => <Status value={o.status} /> },
              { head: "Total", right: true, cell: (o) => formatINR(o.total_amount) },
            ]} />
          </div>
          <div>
            <h3 className="mb-2 text-xl">Points: {formatCount(c.points_balance)}, {c.tier}</h3>
            <Table rows={data.points_ledger} rowKey={(t) => t.id} empty="No points activity." columns={[
              { head: "What", cell: (t) => <>{t.description}<span className="block text-taupe">{formatDate(t.created_at)}</span></> },
              { head: "Points", right: true, cell: (t) => (t.points > 0 ? `+${t.points}` : t.points) },
              { head: "Balance", right: true, cell: (t) => t.balance_after },
            ]} />
          </div>
        </div>
      )}
    </div>
  );
};
