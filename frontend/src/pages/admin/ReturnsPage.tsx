import React, { useState } from "react";
import { api } from "../../lib/api";
import { formatDate, formatINR, statusLabel } from "../../lib/format";
import { useAction, useApi } from "../../lib/hooks";
import { ErrorState } from "../../components/ui/EmptyState";
import { TextField } from "../../components/ui/Field";
import { Modal } from "../../components/ui/Modal";
import { AdminHead, Panel, Status, Table, TextButton } from "./ui";

interface ReturnRow { id: string; order_number: string; customer: string; amount: number; request_type: "return" | "exchange"; exchange_for: string | null; reason: string; details: string; status: string; admin_note: string; created_at: string }
interface RefundRow { id: string; order_number: string; amount: number; reason: string; payment_method: string; status: string; created_at: string }

const stepsFor = (r: ReturnRow): [string, string][] =>
  r.status === "requested" ? [["approved", "Approve"], ["rejected", "Decline"]]
  : r.status === "approved" ? [["picked_up", "Mark as collected"]]
  : r.status === "picked_up" ? [r.request_type === "exchange" ? ["completed", "Send the replacement"] : ["refunded", "Refund and restock"]]
  : [];

export const ReturnsPage: React.FC = () => {
  const returns = useApi<ReturnRow[]>("/admin/returns");
  const refunds = useApi<RefundRow[]>("/admin/refunds");
  const [step, setStep] = useState<{ row: ReturnRow; status: string; label: string } | null>(null);
  const [note, setNote] = useState("");
  const { busy, run } = useAction();
  const reload = () => {
    returns.reload();
    refunds.reload();
  };
  if (returns.error) return <ErrorState message={returns.error} onRetry={reload} />;
  return (
    <>
      <AdminHead title="Returns and refunds" />
      <div className="space-y-6">
        <Panel title="Requests">
          <Table rows={returns.data ?? []} rowKey={(r) => r.id} empty="No return or exchange requests." columns={[
            { head: "Order", cell: (r) => <>{r.order_number}<span className="block text-taupe">{r.customer}</span></> },
            { head: "Request", cell: (r) => <>{statusLabel(r.request_type)}{r.exchange_for && <span className="block text-taupe">{r.exchange_for}</span>}</> },
            { head: "Reason", cell: (r) => <>{r.reason}<span className="block max-w-xs text-taupe">{r.details}</span></> },
            { head: "Asked", cell: (r) => <span className="whitespace-nowrap">{formatDate(r.created_at)}</span> },
            { head: "Order total", right: true, cell: (r) => formatINR(r.amount) },
            { head: "Status", cell: (r) => <Status value={r.status} /> },
            { head: "", cell: (r) => <span className="flex gap-4">{stepsFor(r).map(([status, label]) => <TextButton key={status} onClick={() => { setNote(""); setStep({ row: r, status, label }); }}>{label}</TextButton>)}</span> },
          ]} />
        </Panel>
        <Panel title="Refunds">
          <Table rows={refunds.data ?? []} rowKey={(r) => r.id} empty="No refunds." columns={[
            { head: "Order", cell: (r) => r.order_number },
            { head: "Paid by", cell: (r) => (r.payment_method === "cod" ? "Cash, refund by bank transfer" : "Online, refund through Razorpay") },
            { head: "Reason", cell: (r) => r.reason },
            { head: "Started", cell: (r) => <span className="whitespace-nowrap">{formatDate(r.created_at)}</span> },
            { head: "Amount", right: true, cell: (r) => formatINR(r.amount) },
            { head: "Status", cell: (r) => <Status value={r.status === "manual" ? "to pay" : r.status} /> },
            { head: "", cell: (r) => (
              r.status === "failed" ? <TextButton disabled={busy} onClick={() => run(async () => { await api.post(`/admin/refunds/${r.id}/retry`); reload(); }, "Refund sent again.")}>Try again</TextButton>
              : r.status === "manual" ? <TextButton disabled={busy} onClick={() => run(async () => { await api.post(`/admin/refunds/${r.id}/mark-paid`); reload(); }, "Refund marked as paid.")}>I have paid this</TextButton>
              : null
            ) },
          ]} />
        </Panel>
      </div>
      <Modal open={!!step} onClose={() => setStep(null)} title={`${step?.label ?? ""}: ${step?.row.order_number ?? ""}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await api.put(`/admin/returns/${step!.row.id}`, { status: step!.status, note });
              setStep(null);
              reload();
            }, "Request updated.");
          }}
          className="space-y-5"
        >
          {step?.status === "refunded" && <p>{formatINR(step.row.amount)} will be refunded and the pieces go back into stock.</p>}
          {step?.status === "completed" && <p>One replacement leaves stock and the returned piece goes back in.</p>}
          <TextField label={step?.status === "rejected" ? "Reason, shown to the customer" : "Note for the customer (optional)"} required={step?.status === "rejected"} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <button disabled={busy} className="btn-luxury">{step?.label}</button>
        </form>
      </Modal>
    </>
  );
};
