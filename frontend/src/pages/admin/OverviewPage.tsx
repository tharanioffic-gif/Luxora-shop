import React from "react";
import { Link } from "react-router-dom";
import { formatCount, formatINR } from "../../lib/format";
import { useApi } from "../../lib/hooks";
import { ErrorState } from "../../components/ui/EmptyState";
import { PageLoader } from "../../components/ui/Skeleton";
import { compactINR, periodPoint, RankChart, TimeChart } from "./Charts";
import { AdminHead, Panel, Table } from "./ui";

export interface SalesPoint {
  period: string;
  orders: number;
  revenue: number;
}
export interface LowStock {
  product_id: string;
  product_name: string;
  variant_id: string;
  sku: string;
  size: string;
  color: string;
  available: number;
  threshold: number;
}
interface Overview {
  metrics: Record<"total_sales" | "total_revenue" | "total_customers" | "total_orders" | "pending_orders" | "cancelled_orders" | "average_order_value" | "repeat_purchase_rate", number>;
  best_selling_products: { id: string; name: string; units_sold: number; revenue: number }[];
  low_stock_products: LowStock[];
  monthly_revenue: SalesPoint[];
  daily_sales: SalesPoint[];
  customer_growth: { period: string; customers: number }[];
  category_performance: { category: string; units_sold: number; revenue: number }[];
}

export const OverviewPage: React.FC = () => {
  const { data, error, reload } = useApi<Overview>("/admin/overview");
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  const m = data.metrics;
  const tiles: [string, string][] = [
    ["Orders", formatCount(m.total_orders)],
    ["Pieces sold", formatCount(m.total_sales)],
    ["Customers", formatCount(m.total_customers)],
    ["To send", formatCount(m.pending_orders)],
    ["Cancelled", formatCount(m.cancelled_orders)],
    ["Average order", formatINR(Math.round(m.average_order_value))],
    ["Buyers who came back", `${m.repeat_purchase_rate}%`],
  ];
  return (
    <>
      <AdminHead title="Overview" />
      <div className="mb-6 grid gap-px border border-beige bg-beige lg:grid-cols-[1.3fr_2fr]">
        <div className="bg-white p-6">
          <p className="text-taupe">Revenue, all time</p>
          <p data-testid="revenue" className="mt-1 text-4xl font-medium sm:text-5xl">{formatINR(Math.round(m.total_revenue))}</p>
          <p className="mt-2 text-sm text-taupe">Including GST and delivery, without cancelled and refunded orders</p>
        </div>
        <dl className="grid grid-cols-2 gap-px sm:grid-cols-4">
          {tiles.map(([label, value]) => (
            <div key={label} className="bg-white p-4">
              <dt className="text-sm text-taupe">{label}</dt>
              <dd className="mt-1 text-xl font-medium">{value}</dd>
            </div>
          ))}
          <Link to="/admin/analytics" className="flex items-end bg-white p-4 text-[15px] underline underline-offset-4">All reports</Link>
        </dl>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <TimeChart kind="column" title="Revenue by month" valueName="Revenue" data={data.monthly_revenue.map((p) => periodPoint(p.period, p.revenue))} format={(n) => formatINR(Math.round(n))} axis={compactINR} />
        <TimeChart kind="line" title="Revenue by day, last 30 days" valueName="Revenue" data={data.daily_sales.map((p) => periodPoint(p.period, p.revenue))} format={(n) => formatINR(Math.round(n))} axis={compactINR} />
        <TimeChart kind="column" title="New customers by month" valueName="New customers" data={data.customer_growth.map((p) => periodPoint(p.period, p.customers))} format={formatCount} />
        <RankChart title="Sales by category, before GST and delivery" valueName="Revenue" data={data.category_performance.map((c) => ({ label: c.category, value: c.revenue }))} format={(n) => formatINR(Math.round(n))} />
        <Panel title="Best sellers">
          <Table
            rows={data.best_selling_products}
            rowKey={(r) => r.id ?? r.name}
            columns={[
              { head: "Product", cell: (r) => r.name },
              { head: "Sold", right: true, cell: (r) => formatCount(r.units_sold) },
              { head: "Revenue", right: true, cell: (r) => formatINR(Math.round(r.revenue)) },
            ]}
          />
        </Panel>
        <Panel title="Running low" action={<Link to="/admin/products" className="text-sm underline underline-offset-4">Manage stock</Link>}>
          <Table
            rows={data.low_stock_products}
            rowKey={(r) => r.variant_id}
            empty="Everything is well stocked."
            columns={[
              { head: "Product", cell: (r) => <>{r.product_name}<span className="block text-taupe">{r.color}, {r.size}</span></> },
              { head: "Left", right: true, cell: (r) => <span className={r.available === 0 ? "text-clay" : ""}>{r.available === 0 ? "Sold out" : r.available}</span> },
            ]}
          />
        </Panel>
      </div>
    </>
  );
};
