import React, { useState } from "react";
import { X } from "lucide-react";
import { api } from "../../lib/api";
import { formatDate, statusLabel } from "../../lib/format";
import { useAction, useApi } from "../../lib/hooks";
import type { SizeChartRow } from "../../types";
import { Checkbox, SelectField, TextArea, TextField } from "../../components/ui/Field";
import { Modal } from "../../components/ui/Modal";
import { AdminHead, fromLocalInput, Panel, Status, Table, TextButton, toLocalInput } from "./ui";

interface CategoryRow { id: string; name: string; description: string; image_url: string | null; sort_order: number; is_active: boolean; product_count: number }
interface CollectionRow { id: string; name: string; description: string; banner_image_url: string | null; season: string | null; is_exclusive: boolean; is_limited_edition: boolean; is_featured: boolean; early_access_tier: string | null; launch_at: string | null; ends_at: string | null; is_active: boolean; product_count: number }
interface ChartRow { id: string; name: string; category_type: string; measurements: SizeChartRow[]; fit_notes: string; product_count: number }
type Kind = "categories" | "collections" | "size-charts";

function useTaxonomy<T extends { id: string }>(kind: Kind) {
  const list = useApi<T[]>(`/admin/${kind}`);
  const [editing, setEditing] = useState<T | "new" | null>(null);
  const action = useAction();
  const save = (body: unknown) =>
    action.run(async () => {
      await (editing === "new" ? api.post(`/admin/${kind}`, body) : api.put(`/admin/${kind}/${(editing as T).id}`, body));
      setEditing(null);
      list.reload();
    }, "Saved.");
  const remove = (id: string) =>
    action.run(async () => {
      await api.del(`/admin/${kind}/${id}`);
      list.reload();
    }, "Deleted.");
  return { rows: list.data ?? [], editing, setEditing, save, remove, busy: action.busy };
}

/** Uploads one picture and hands back its address. */
const ImageField: React.FC<{ label: string; value: string; onChange: (url: string) => void }> = ({ label, value, onChange }) => {
  const { busy, run } = useAction();
  return (
    <div>
      <TextField label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder="/images/… or https://…" />
      <label className="mt-2 inline-block cursor-pointer text-sm underline underline-offset-4">
        {busy ? "Uploading…" : "Upload a picture"}
        <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const body = new FormData();
          body.append("file", file);
          run(async () => onChange((await api.upload<{ url: string }>("/admin/upload-media", body)).url));
        }} />
      </label>
    </div>
  );
};

export const CataloguePage: React.FC = () => (
  <>
    <AdminHead title="Categories and collections" />
    <div className="space-y-6">
      <Collections />
      <Categories />
      <SizeCharts />
    </div>
  </>
);

const RowActions: React.FC<{ onEdit: () => void; onDelete: () => void; used: number; busy: boolean }> = ({ onEdit, onDelete, used, busy }) => (
  <span className="flex gap-4">
    <TextButton onClick={onEdit}>Edit</TextButton>
    <TextButton disabled={busy || used > 0} title={used > 0 ? "Move its products first" : undefined} onClick={onDelete} className="text-taupe">Delete</TextButton>
  </span>
);

const Categories: React.FC = () => {
  const t = useTaxonomy<CategoryRow>("categories");
  return (
    <Panel title="Categories" action={<button onClick={() => t.setEditing("new")} className="btn-outline-luxury btn-small">Add category</button>}>
      <Table rows={[...t.rows].sort((a, b) => a.sort_order - b.sort_order)} rowKey={(c) => c.id} columns={[
        { head: "Name", cell: (c) => c.name },
        { head: "Order", right: true, cell: (c) => c.sort_order },
        { head: "Products", right: true, cell: (c) => c.product_count },
        { head: "Status", cell: (c) => <Status value={c.is_active ? "active" : "hidden"} /> },
        { head: "", cell: (c) => <RowActions used={c.product_count} busy={t.busy} onEdit={() => t.setEditing(c)} onDelete={() => t.remove(c.id)} /> },
      ]} />
      <Modal open={!!t.editing} onClose={() => t.setEditing(null)} title={t.editing === "new" ? "New category" : "Edit category"}>
        {t.editing && <CategoryForm row={t.editing === "new" ? null : t.editing} busy={t.busy} onSave={t.save} />}
      </Modal>
    </Panel>
  );
};

const CategoryForm: React.FC<{ row: CategoryRow | null; busy: boolean; onSave: (body: unknown) => void }> = ({ row, busy, onSave }) => {
  const [f, setF] = useState({ name: row?.name ?? "", description: row?.description ?? "", image_url: row?.image_url ?? "", sort_order: String(row?.sort_order ?? 0), is_active: row?.is_active ?? true });
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave({ ...f, image_url: f.image_url || null, sort_order: Number(f.sort_order) }); }} className="space-y-4">
      <TextField label="Name" required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <TextArea label="Description" rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      <ImageField label="Picture" value={f.image_url} onChange={(image_url) => setF({ ...f, image_url })} />
      <TextField label="Position in lists" type="number" value={f.sort_order} onChange={(e) => setF({ ...f, sort_order: e.target.value })} />
      <Checkbox label="Visible in the shop" checked={f.is_active} onChange={(is_active) => setF({ ...f, is_active })} />
      <button disabled={busy} className="btn-luxury">Save</button>
    </form>
  );
};

const Collections: React.FC = () => {
  const t = useTaxonomy<CollectionRow>("collections");
  return (
    <Panel title="Collections, campaigns and drops" action={<button onClick={() => t.setEditing("new")} className="btn-outline-luxury btn-small">Add collection</button>}>
      <Table rows={t.rows} rowKey={(c) => c.id} columns={[
        { head: "Name", cell: (c) => <>{c.name}<span className="block text-taupe">{c.season}</span></> },
        { head: "Opens", cell: (c) => (c.launch_at ? formatDate(c.launch_at, true) : "Open") },
        { head: "Shown as", cell: (c) => [c.is_featured && "Featured", c.is_exclusive && "Exclusive", c.is_limited_edition && "Limited"].filter(Boolean).join(", ") || "Standard" },
        { head: "Early access", cell: (c) => c.early_access_tier ?? "None" },
        { head: "Products", right: true, cell: (c) => c.product_count },
        { head: "Status", cell: (c) => <Status value={c.is_active ? "active" : "hidden"} /> },
        { head: "", cell: (c) => <RowActions used={c.product_count} busy={t.busy} onEdit={() => t.setEditing(c)} onDelete={() => t.remove(c.id)} /> },
      ]} />
      <Modal open={!!t.editing} onClose={() => t.setEditing(null)} title={t.editing === "new" ? "New collection" : "Edit collection"} maxWidth="max-w-2xl">
        {t.editing && <CollectionForm row={t.editing === "new" ? null : t.editing} busy={t.busy} onSave={t.save} />}
      </Modal>
    </Panel>
  );
};

const CollectionForm: React.FC<{ row: CollectionRow | null; busy: boolean; onSave: (body: unknown) => void }> = ({ row, busy, onSave }) => {
  const [f, setF] = useState({
    name: row?.name ?? "", description: row?.description ?? "", banner_image_url: row?.banner_image_url ?? "", season: row?.season ?? "", early_access_tier: row?.early_access_tier ?? "",
    launch_at: toLocalInput(row?.launch_at), ends_at: toLocalInput(row?.ends_at), is_featured: row?.is_featured ?? false, is_exclusive: row?.is_exclusive ?? false, is_limited_edition: row?.is_limited_edition ?? false, is_active: row?.is_active ?? true,
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({ ...f, banner_image_url: f.banner_image_url || null, season: f.season || null, early_access_tier: f.early_access_tier || null, launch_at: fromLocalInput(f.launch_at), ends_at: fromLocalInput(f.ends_at) });
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Name" required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <TextField label="Season or occasion" value={f.season} onChange={(e) => setF({ ...f, season: e.target.value })} />
        <TextField label="Opens" type="datetime-local" hint="Leave empty to open now." value={f.launch_at} onChange={(e) => setF({ ...f, launch_at: e.target.value })} />
        <TextField label="Closes" type="datetime-local" hint="Leave empty to keep it open." value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} />
      </div>
      <TextArea label="Description" rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      <ImageField label="Banner" value={f.banner_image_url} onChange={(banner_image_url) => setF({ ...f, banner_image_url })} />
      <SelectField label="Early access before it opens" value={f.early_access_tier} onChange={(e) => setF({ ...f, early_access_tier: e.target.value })}>
        <option value="">Nobody</option>
        {["Silver", "Gold", "Platinum"].map((t) => <option key={t} value={t}>{t} members and above</option>)}
      </SelectField>
      <div className="flex flex-wrap gap-x-8">
        <Checkbox label="Featured on the home page" checked={f.is_featured} onChange={(v) => setF({ ...f, is_featured: v })} />
        <Checkbox label="Show on the drops page" checked={f.is_exclusive} onChange={(v) => setF({ ...f, is_exclusive: v })} />
        <Checkbox label="Limited edition" checked={f.is_limited_edition} onChange={(v) => setF({ ...f, is_limited_edition: v })} />
        <Checkbox label="Visible in the shop" checked={f.is_active} onChange={(v) => setF({ ...f, is_active: v })} />
      </div>
      <button disabled={busy} className="btn-luxury">Save</button>
    </form>
  );
};

const SizeCharts: React.FC = () => {
  const t = useTaxonomy<ChartRow>("size-charts");
  return (
    <Panel title="Size charts" action={<button onClick={() => t.setEditing("new")} className="btn-outline-luxury btn-small">Add size chart</button>}>
      <Table rows={t.rows} rowKey={(c) => c.id} columns={[
        { head: "Name", cell: (c) => c.name },
        { head: "For", cell: (c) => statusLabel(c.category_type) },
        { head: "Sizes", cell: (c) => c.measurements.map((m) => m.size).join(", ") },
        { head: "Products", right: true, cell: (c) => c.product_count },
        { head: "", cell: (c) => <RowActions used={c.product_count} busy={t.busy} onEdit={() => t.setEditing(c)} onDelete={() => t.remove(c.id)} /> },
      ]} />
      <Modal open={!!t.editing} onClose={() => t.setEditing(null)} title={t.editing === "new" ? "New size chart" : "Edit size chart"} maxWidth="max-w-5xl">
        {t.editing && <ChartForm row={t.editing === "new" ? null : t.editing} busy={t.busy} onSave={t.save} />}
      </Modal>
    </Panel>
  );
};

const MEASURES = ["chest", "waist", "hip", "height", "weight"] as const;
type Draft = { size: string } & Record<(typeof MEASURES)[number], [string, string]>;
const blank = (): Draft => ({ size: "", chest: ["", ""], waist: ["", ""], hip: ["", ""], height: ["", ""], weight: ["", ""] });

const ChartForm: React.FC<{ row: ChartRow | null; busy: boolean; onSave: (body: unknown) => void }> = ({ row, busy, onSave }) => {
  const [f, setF] = useState({ name: row?.name ?? "", category_type: row?.category_type ?? "tops", fit_notes: row?.fit_notes ?? "" });
  const [rows, setRows] = useState<Draft[]>(row?.measurements.map((m) => ({ size: m.size, ...Object.fromEntries(MEASURES.map((k) => [k, m[k].map(String)])) }) as Draft) ?? [blank()]);
  const change = (i: number, patch: Partial<Draft>) => setRows((all) => all.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({ ...f, measurements: rows.map((r) => ({ size: r.size, ...Object.fromEntries(MEASURES.map((k) => [k, r[k].map(Number)])) })) });
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Name" required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <SelectField label="For" value={f.category_type} onChange={(e) => setF({ ...f, category_type: e.target.value })}>
          {["tops", "dresses", "bottoms", "jackets", "ethnic", "kids"].map((c) => <option key={c} value={c}>{statusLabel(c)}</option>)}
        </SelectField>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[52rem] text-left text-sm">
          <thead><tr>{["Size", "Chest (cm)", "Waist (cm)", "Hip (cm)", "Height (cm)", "Weight (kg)", ""].map((h) => <th key={h} className="pb-2 pr-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="pb-2 pr-3"><input aria-label="Size" required value={r.size} onChange={(e) => change(i, { size: e.target.value })} className="input-luxury w-20 px-2 py-2" /></td>
                {MEASURES.map((k) => (
                  <td key={k} className="pb-2 pr-3">
                    <span className="flex items-center gap-1">
                      {[0, 1].map((side) => (
                        <input key={side} aria-label={`${statusLabel(k)} ${side ? "to" : "from"}`} type="number" step="0.5" min={0} required value={r[k][side]} onChange={(e) => change(i, { [k]: side ? [r[k][0], e.target.value] : [e.target.value, r[k][1]] } as Partial<Draft>)} className="input-luxury w-[4.25rem] px-2 py-2" />
                      ))}
                    </span>
                  </td>
                ))}
                <td className="pb-2"><button type="button" aria-label="Remove this size" disabled={rows.length === 1} onClick={() => setRows((all) => all.filter((_, n) => n !== i))} className="p-2 disabled:opacity-30"><X className="h-4 w-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <TextButton onClick={() => setRows([...rows, blank()])}>Add a size</TextButton>
      <TextArea label="Notes on fit" rows={2} value={f.fit_notes} onChange={(e) => setF({ ...f, fit_notes: e.target.value })} />
      <button disabled={busy} className="btn-luxury">Save</button>
    </form>
  );
};
