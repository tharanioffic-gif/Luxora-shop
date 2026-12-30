import React, { useState } from "react";
import { api, mediaUrl } from "../../lib/api";
import { formatINR } from "../../lib/format";
import { useAction, useApi } from "../../lib/hooks";
import type { Product } from "../../types";
import { ErrorState } from "../../components/ui/EmptyState";
import { Modal } from "../../components/ui/Modal";
import { PageLoader } from "../../components/ui/Skeleton";
import { ProductForm } from "./ProductForm";
import { AdminHead, Panel, SearchBox, Status, Table, TextButton } from "./ui";

export const ProductsPage: React.FC = () => {
  const [q, setQ] = useState("");
  const { data, error, reload } = useApi<Product[]>(`/admin/products?q=${encodeURIComponent(q)}`);
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [stock, setStock] = useState<Product | null>(null);
  const [removing, setRemoving] = useState<Product | null>(null);
  const { busy, run } = useAction();
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (editing) {
    return (
      <ProductForm
        product={editing === "new" ? null : editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          reload();
        }}
      />
    );
  }
  return (
    <>
      <AdminHead title="Products and stock">
        <SearchBox label="Search name or SKU" onSearch={setQ} />
        <button onClick={() => setEditing("new")} className="btn-luxury btn-small">Add product</button>
      </AdminHead>
      <Panel>
        {!data ? <PageLoader /> : (
          <Table
            rows={data}
            rowKey={(p) => p.id}
            empty="No products match."
            columns={[
              { head: "Product", cell: (p) => (
                <span className="flex min-w-[14rem] gap-3">
                  <img src={mediaUrl(p.images[0]?.url)} alt="" className="h-14 w-11 object-cover" />
                  <span>{p.name}<span className="block text-taupe">{p.sku}</span></span>
                </span>
              ) },
              { head: "Category", cell: (p) => <>{p.category_name}<span className="block text-taupe">{p.collection_name}</span></> },
              { head: "Price", right: true, cell: (p) => <>{formatINR(p.effective_price)}{p.discount_percent > 0 && <s className="block text-taupe">{formatINR(p.price)}</s>}</> },
              { head: "Stock", right: true, cell: (p) => <TextButton onClick={() => setStock(p)} aria-label={`Stock of ${p.name}`}>{p.total_stock}</TextButton> },
              { head: "Sold", right: true, cell: (p) => p.sold_count },
              { head: "Status", cell: (p) => <Status value={p.is_active ? "active" : "hidden"} /> },
              { head: "", cell: (p) => (
                <span className="flex gap-4">
                  <TextButton onClick={() => setEditing(p)}>Edit</TextButton>
                  {p.is_active && <TextButton onClick={() => setRemoving(p)} className="text-taupe">Delete</TextButton>}
                </span>
              ) },
            ]}
          />
        )}
      </Panel>
      <Modal open={!!stock} onClose={() => { setStock(null); reload(); }} title={`Stock: ${stock?.name ?? ""}`} maxWidth="max-w-2xl">
        {stock?.variants.filter((v) => v.is_active).map((v) => <StockRow key={v.id} variant={v} />)}
      </Modal>
      <Modal open={!!removing} onClose={() => setRemoving(null)} title={`Delete ${removing?.name ?? ""}?`}>
        <p className="mb-6">It disappears from the shop at once. Past orders and invoices keep it, and you can bring it back by editing it and ticking “Visible in the shop”.</p>
        <button disabled={busy} onClick={() => run(async () => { await api.del(`/admin/products/${removing!.id}`); setRemoving(null); reload(); }, "Product removed from sale.")} className="btn-luxury">Delete product</button>
      </Modal>
    </>
  );
};

const StockRow: React.FC<{ variant: Product["variants"][number] }> = ({ variant }) => {
  const [quantity, setQuantity] = useState(String(variant.available_stock));
  const [threshold, setThreshold] = useState(String(variant.low_stock_threshold));
  const { busy, run } = useAction();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => api.put(`/admin/inventory/${variant.id}`, { quantity: Number(quantity), low_stock_threshold: Number(threshold) }), "Stock updated.");
      }}
      className="grid grid-cols-[1fr_5.5rem_5.5rem_auto] items-end gap-3 border-b border-beige py-3"
    >
      <span>{variant.color}, {variant.size}<span className="block text-sm text-taupe">{variant.sku}</span></span>
      <label className="text-sm">In stock<input type="number" min={0} required value={quantity} onChange={(e) => setQuantity(e.target.value)} className="input-luxury px-3 py-2" /></label>
      <label className="text-sm">Warn at<input type="number" min={0} required value={threshold} onChange={(e) => setThreshold(e.target.value)} className="input-luxury px-3 py-2" /></label>
      <button disabled={busy} className="btn-outline-luxury btn-small">Save</button>
    </form>
  );
};
