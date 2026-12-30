import React, { useState } from "react";
import { Download } from "lucide-react";
import { downloadFile } from "../../lib/api";
import { formatCount, formatINR, statusLabel } from "../../lib/format";
import { useAction, useApi } from "../../lib/hooks";
import { ErrorState } from "../../components/ui/EmptyState";
import { PageLoader } from "../../components/ui/Skeleton";
import { compactINR, periodPoint, RankChart, TimeChart } from "./Charts";
import type { LowStock, SalesPoint } from "./OverviewPage";
import { AdminHead, Panel, Status, Table, TextButton } from "./ui";

interface Report {
  sales: SalesPoint[];
  products: { id: string | null; name: string; units_sold: number; revenue: number; orders: number }[];
  categories: { category: string; units_sold: number; revenue: number }[];
  coupons: { code: string; type: string; active: boolean; uses: number; discount_given: number; revenue: number }[];
  customers: { buyers: number; repeat_buyers: number; repeat_purchase_rate: number; retention_rate_90d: number | null };
  inventory: LowStock[];
}
const PERIODS: [string, string][] = [["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["annual", "Annual"]];

export const AnalyticsPage: React.FC = () => {
  const [period, setPeriod] = useState("monthly");
  const { data, error, loading, reload } = useApi<Report>(`/admin/analytics?period=${period}`);
  const { busy, run } = useAction();
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;

  const exportButton = (report: string) => (
    <TextButton disabled={busy} onClick={() => run(() => downloadFile(`/admin/reports/${report}.csv?period=${period}`, `luxora-${report}.csv`))} aria-label={`Export ${report} as CSV`} className="inline-flex items-center gap-1.5 text-sm">
      <Download className="h-3.5 w-3.5" /> CSV
    </TextButton>
  );
  const orders = data.sales.reduce((n, s) => n + s.orders, 0);
  const revenue = data.sales.reduce((n, s) => n + s.revenue, 0);
  const inr = (n: number) => formatINR(Math.round(n));
  const kind = period === "daily" ? "line" : "column";
  const points = (pick: (s: SalesPoint) => number) => data.sales.map((s) => periodPoint(s.period, pick(s), period === "weekly"));

  return (
    <>
      <AdminHead title="Analytics">
        <div role="group" aria-label="Period" className="flex">
          {PERIODS.map(([key, label]) => (
            <button key={key} aria-pressed={period === key} onClick={() => setPeriod(key)} className="chip -ml-px">{label}</button>
          ))}
        </div>
        {exportButton("sales")}
      </AdminHead>
      <div className={loading ? "opacity-50" : ""}>
        <dl className="mb-6 grid grid-cols-2 gap-px border border-beige bg-beige lg:grid-cols-5">
          {[
            ["Revenue in this view", inr(revenue)],
            ["Orders in this view", formatCount(orders)],
            ["Average order", orders ? inr(revenue / orders) : "None yet"],
            ["Bought more than once", `${data.customers.repeat_buyers} of ${data.customers.buyers}`],
            ["Bought again within 90 days", data.customers.retention_rate_90d == null ? "Too early to say" : `${data.customers.retention_rate_90d}%`],
          ].map(([label, value]) => (
            <div key={label} className="bg-white p-4">
              <dt className="text-sm text-taupe">{label}</dt>
              <dd className="mt-1 text-xl font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="grid gap-6 xl:grid-cols-2">
          <TimeChart kind={kind} title="Revenue" valueName="Revenue" data={points((s) => s.revenue)} format={inr} axis={compactINR} />
          <TimeChart kind={kind} title="Orders" valueName="Orders" data={points((s) => s.orders)} format={formatCount} />
          <TimeChart kind={kind} title="Average order value" valueName="Average order" data={points((s) => (s.orders ? s.revenue / s.orders : 0))} format={inr} axis={compactINR} />
          <RankChart title="Sales by category, all time, before GST" valueName="Revenue" data={data.categories.map((c) => ({ label: c.category, value: c.revenue }))} format={inr} />
          <Panel title="Products, all time" action={exportButton("products")}>
            <div className="max-h-96 overflow-y-auto">
              <Table rows={data.products} rowKey={(r) => r.id ?? r.name} columns={[
                { head: "Product", cell: (r) => r.name },
                { head: "Sold", right: true, cell: (r) => r.units_sold },
                { head: "Orders", right: true, cell: (r) => r.orders },
                { head: "Revenue", right: true, cell: (r) => inr(r.revenue) },
              ]} />
            </div>
          </Panel>
          <Panel title="Stock" action={exportButton("inventory")}>
            <div className="max-h-96 overflow-y-auto">
              <Table rows={data.inventory} rowKey={(r) => r.variant_id} columns={[
                { head: "Piece", cell: (r) => <>{r.product_name}<span className="block text-taupe">{r.color}, {r.size}</span></> },
                { head: "SKU", cell: (r) => <span className="text-taupe">{r.sku}</span> },
                { head: "Available", right: true, cell: (r) => <span className={r.available <= r.threshold ? "font-medium text-clay" : ""}>{r.available}</span> },
              ]} />
            </div>
          </Panel>
          <Panel title="Coupons" action={exportButton("coupons")}>
            <Table rows={data.coupons} rowKey={(r) => r.code} columns={[
              { head: "Code", cell: (r) => <>{r.code}<span className="block text-taupe">{statusLabel(r.type)}</span></> },
              { head: "Status", cell: (r) => <Status value={r.active ? "active" : "off"} /> },
              { head: "Used", right: true, cell: (r) => r.uses },
              { head: "Discount given", right: true, cell: (r) => inr(r.discount_given) },
              { head: "Revenue", right: true, cell: (r) => inr(r.revenue) },
            ]} />
          </Panel>
          <Panel title="Other exports">
            <ul className="space-y-3">
              <li className="flex justify-between">Categories {exportButton("categories")}</li>
              <li className="flex justify-between">Customer retention {exportButton("customers")}</li>
              <li className="flex justify-between">Every order {exportButton("orders")}</li>
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
};
