import React, { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import { formatCount, formatDate, formatINR, plural, statusLabel } from "../../lib/format";
import { useAction, useApi } from "../../lib/hooks";
import { useToast } from "../../context/ToastContext";
import { Checkbox, SelectField, TextArea, TextField } from "../../components/ui/Field";
import { Modal } from "../../components/ui/Modal";
import { AdminHead, fromLocalInput, Panel, Status, Table, TextButton, toLocalInput } from "./ui";

interface Coupon { id: string; code: string; description: string; discount_type: "percent" | "fixed" | "free_shipping"; discount_value: number; min_order_amount: number; max_discount_amount: number | null; used_count: number; usage_limit: number | null; per_user_limit: number; starts_at: string | null; expires_at: string | null; is_active: boolean }

const worth = (c: Coupon) => (c.discount_type === "percent" ? `${c.discount_value}% off` : c.discount_type === "fixed" ? `${formatINR(c.discount_value)} off` : "Free delivery");
const couponState = (c: Coupon) => {
  const now = Date.now();
  if (!c.is_active) return "off";
  if (c.expires_at && Date.parse(c.expires_at) < now) return "expired";
  if (c.starts_at && Date.parse(c.starts_at) > now) return "scheduled";
  return "active";
};

export const MarketingPage: React.FC = () => {
  const { data, reload } = useApi<Coupon[]>("/admin/coupons");
  const [editing, setEditing] = useState<Coupon | "new" | null>(null);
  return (
    <>
      <AdminHead title="Coupons and newsletter" />
      <div className="space-y-6">
        <Panel title="Coupons" action={<button onClick={() => setEditing("new")} className="btn-outline-luxury btn-small">Add coupon</button>}>
          <Table rows={data ?? []} rowKey={(c) => c.id} empty="No coupons yet." columns={[
            { head: "Code", cell: (c) => <>{c.code}<span className="block text-taupe">{c.description}</span></> },
            { head: "Gives", cell: worth },
            { head: "From", right: true, cell: (c) => formatINR(c.min_order_amount) },
            { head: "Used", right: true, cell: (c) => `${c.used_count}${c.usage_limit ? ` of ${c.usage_limit}` : ""}` },
            { head: "Ends", cell: (c) => (c.expires_at ? formatDate(c.expires_at) : "Never") },
            { head: "Status", cell: (c) => <Status value={couponState(c)} /> },
            { head: "", cell: (c) => <TextButton onClick={() => setEditing(c)}>Edit</TextButton> },
          ]} />
        </Panel>
        <Panel title="Seasonal campaigns">
          <p className="max-w-2xl text-taupe">A campaign is a collection with a banner, a season and opening dates. <Link to="/admin/catalogue" className="text-obsidian underline underline-offset-4">Manage collections</Link>, and tick “Featured on the home page” to promote one.</p>
        </Panel>
        <Newsletter />
      </div>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "New coupon" : "Edit coupon"} maxWidth="max-w-2xl">
        {editing && <CouponForm coupon={editing === "new" ? null : editing} onSaved={() => { setEditing(null); reload(); }} />}
      </Modal>
    </>
  );
};

const CouponForm: React.FC<{ coupon: Coupon | null; onSaved: () => void }> = ({ coupon: c, onSaved }) => {
  const [f, setF] = useState({
    code: c?.code ?? "", description: c?.description ?? "", discount_type: c?.discount_type ?? "percent", discount_value: c ? String(c.discount_value) : "", min_order_amount: String(c?.min_order_amount ?? 0),
    max_discount_amount: c?.max_discount_amount != null ? String(c.max_discount_amount) : "", usage_limit: c?.usage_limit != null ? String(c.usage_limit) : "", per_user_limit: String(c?.per_user_limit ?? 1),
    starts_at: toLocalInput(c?.starts_at), expires_at: toLocalInput(c?.expires_at), is_active: c?.is_active ?? true,
  });
  const { busy, run } = useAction();
  const bind = (key: keyof typeof f) => ({ value: f[key] as string, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [key]: e.target.value }) });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const optional = (v: string) => (v === "" ? null : Number(v));
    const body = {
      ...f, discount_value: f.discount_type === "free_shipping" ? 0 : Number(f.discount_value), min_order_amount: Number(f.min_order_amount), max_discount_amount: optional(f.max_discount_amount),
      usage_limit: optional(f.usage_limit), per_user_limit: Number(f.per_user_limit), starts_at: fromLocalInput(f.starts_at), expires_at: fromLocalInput(f.expires_at),
    };
    run(async () => {
      await (c ? api.put(`/admin/coupons/${c.id}`, body) : api.post("/admin/coupons", body));
      onSaved();
    }, "Coupon saved.");
  };
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <TextField label="Code" required minLength={3} maxLength={40} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} />
      <TextField label="Description" maxLength={255} {...bind("description")} />
      <SelectField label="Gives" {...bind("discount_type")}><option value="percent">Percentage off</option><option value="fixed">Amount off</option><option value="free_shipping">Free delivery</option></SelectField>
      {f.discount_type !== "free_shipping" && <TextField label={f.discount_type === "percent" ? "Percent" : "Amount (₹)"} type="number" min={1} max={f.discount_type === "percent" ? 100 : undefined} step="0.01" required {...bind("discount_value")} />}
      <TextField label="Minimum order (₹)" type="number" min={0} required {...bind("min_order_amount")} />
      {f.discount_type === "percent" && <TextField label="Largest discount (₹)" type="number" min={1} hint="Leave empty for no limit." {...bind("max_discount_amount")} />}
      <TextField label="Uses in total" type="number" min={1} hint="Leave empty for no limit." {...bind("usage_limit")} />
      <TextField label="Uses per customer" type="number" min={1} required {...bind("per_user_limit")} />
      <TextField label="Starts" type="datetime-local" {...bind("starts_at")} />
      <TextField label="Ends" type="datetime-local" {...bind("expires_at")} />
      <div className="sm:col-span-2"><Checkbox label="Switched on" checked={f.is_active} onChange={(is_active) => setF({ ...f, is_active })} /></div>
      <button disabled={busy} className="btn-luxury justify-self-start">Save</button>
    </form>
  );
};

const Newsletter: React.FC = () => {
  const { data, reload } = useApi<{ email_configured: boolean; active_subscribers: number; campaigns: { id: string; subject: string; recipient_count: number; delivery: string; created_at: string }[] }>("/admin/newsletter");
  const [f, setF] = useState({ subject: "", body: "" });
  const [confirming, setConfirming] = useState(false);
  const { showToast } = useToast();
  const { busy, run } = useAction();
  if (!data) return null;
  return (
    <Panel title={`Newsletter, ${plural(data.active_subscribers, "subscriber")}`}>
      {!data.email_configured && <p className="mb-5 border-l-2 border-gold bg-cream px-4 py-3">Email is not set up, so campaigns cannot be sent. Add SMTP_HOST, SMTP_USER and SMTP_PASSWORD on the server.</p>}
      <form onSubmit={(e) => { e.preventDefault(); setConfirming(true); }} className="mb-6 max-w-2xl space-y-4">
        <TextField label="Subject" required minLength={3} maxLength={160} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />
        <TextArea label="Message" required minLength={10} maxLength={5000} rows={6} hint="Plain text. An unsubscribe link is added to each email." value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
        <button disabled={!data.email_configured || !data.active_subscribers} className="btn-luxury">Send to {plural(data.active_subscribers, "subscriber")}</button>
      </form>
      <Table rows={data.campaigns} rowKey={(c) => c.id} empty="No campaigns sent yet." columns={[
        { head: "Subject", cell: (c) => c.subject },
        { head: "Sent", cell: (c) => formatDate(c.created_at, true) },
        { head: "To", right: true, cell: (c) => formatCount(c.recipient_count) },
        { head: "Delivery", cell: (c) => statusLabel(c.delivery) },
      ]} />
      <Modal open={confirming} onClose={() => setConfirming(false)} title="Send this campaign?">
        <p className="mb-6">“{f.subject}” goes to {plural(data.active_subscribers, "person", "people")} straight away. It cannot be called back.</p>
        <button disabled={busy} onClick={() => run(async () => {
          showToast((await api.post<{ message: string }>("/admin/newsletter/campaigns", f)).message);
          setF({ subject: "", body: "" });
          setConfirming(false);
          reload();
        })} className="btn-luxury">Send now</button>
      </Modal>
    </Panel>
  );
};
