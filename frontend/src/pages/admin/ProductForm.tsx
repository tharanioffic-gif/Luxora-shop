import React, { useState } from "react";
import { ArrowLeft, ArrowUp, X } from "lucide-react";
import { api, mediaUrl } from "../../lib/api";
import { OCCASIONS } from "../../lib/catalog";
import { statusLabel } from "../../lib/format";
import { useAction, useApi } from "../../lib/hooks";
import type { Product } from "../../types";
import { Checkbox, SelectField, TextArea, TextField } from "../../components/ui/Field";
import { AdminHead, Panel, TextButton } from "./ui";

interface VariantRow {
  id: string | null;
  sku: string | null;
  size: string;
  color: string;
  color_hex: string;
  price_override: string;
  quantity: string;
  low_stock_threshold: string;
}
interface ImageRow {
  url: string;
  alt_text: string;
  color: string;
}
type Named = { id: string; name: string };

const SLOTS = [["top", "Top"], ["bottom", "Bottom"], ["dress", "Dress"], ["jacket", "Jacket"], ["accessory", "Accessory"]];
const FLAGS: [string, string][] = [
  ["is_active", "Visible in the shop"],
  ["is_featured", "Featured"],
  ["is_new_arrival", "New arrival"],
  ["is_best_seller", "Best seller"],
  ["is_trending", "Trending"],
  ["is_limited_edition", "Limited edition"],
];

export const ProductForm: React.FC<{ product: Product | null; onClose: () => void; onSaved: () => void }> = ({ product: p, onClose, onSaved }) => {
  const { data: categories } = useApi<Named[]>("/admin/categories");
  const { data: collections } = useApi<Named[]>("/admin/collections");
  const { data: charts } = useApi<Named[]>("/admin/size-charts");
  const { busy, run } = useAction();

  const [form, setForm] = useState<Record<string, string>>({
    sku: p?.sku ?? "", name: p?.name ?? "", brand: p?.brand ?? "LUXORA", category_id: p?.category_id ?? "", collection_id: p?.collection_id ?? "",
    size_chart_id: p?.size_chart_id ?? "", gender: p?.gender ?? "women", price: p ? String(p.price) : "", discount_price: p?.discount_price != null ? String(p.discount_price) : "",
    gst_percent: p?.gst_rate != null ? String(+(p.gst_rate * 100).toFixed(2)) : "", description: p?.description ?? "", fabric_details: p?.fabric_details ?? "",
    care_instructions: p?.care_instructions ?? "", video_url: p?.video_url ?? "", style_tags: p?.style_tags.join(", ") ?? "", outfit_slot: p?.outfit_slot ?? "top",
  });
  const [flags, setFlags] = useState<Record<string, boolean>>(Object.fromEntries(FLAGS.map(([k]) => [k, p ? !!p[k as keyof Product] : k === "is_active" || k === "is_new_arrival"])));
  const [occasions, setOccasions] = useState<string[]>(p?.occasions ?? ["casual"]);
  const [images, setImages] = useState<ImageRow[]>(p?.images.map((i) => ({ url: i.url, alt_text: i.alt_text, color: i.color ?? "" })) ?? []);
  const [variants, setVariants] = useState<VariantRow[]>(
    p?.variants.filter((v) => v.is_active).map((v) => ({
      id: v.id, sku: v.sku, size: v.size, color: v.color, color_hex: v.color_hex, price_override: v.price_override != null ? String(v.price_override) : "",
      quantity: String(v.available_stock), low_stock_threshold: String(v.low_stock_threshold),
    })) ?? [],
  );
  const [adding, setAdding] = useState({ sizes: "S, M, L", color: "", hex: "#111111", quantity: "10" });
  const [error, setError] = useState("");

  const bind = (key: string) => ({ value: form[key], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value }) });
  const setVariant = (i: number, change: Partial<VariantRow>) => setVariants((rows) => rows.map((r, n) => (n === i ? { ...r, ...change } : r)));

  const addVariants = () => {
    const color = adding.color.trim();
    if (!color) return setError("Name the colour before adding sizes.");
    setError("");
    const sizes = adding.sizes.split(",").map((s) => s.trim()).filter(Boolean);
    const fresh = sizes.filter((s) => !variants.some((v) => v.size.toLowerCase() === s.toLowerCase() && v.color.toLowerCase() === color.toLowerCase()));
    setVariants([...variants, ...fresh.map((size) => ({ id: null, sku: null, size, color, color_hex: adding.hex, price_override: "", quantity: adding.quantity || "0", low_stock_threshold: "5" }))]);
    setAdding({ ...adding, color: "" });
  };
  const upload = (files: FileList | null) => {
    if (!files?.length) return;
    run(async () => {
      for (const file of files) {
        const body = new FormData();
        body.append("file", file);
        const { url, media_type } = await api.upload<{ url: string; media_type: string }>("/admin/upload-media", body);
        if (media_type === "video") setForm((f) => ({ ...f, video_url: url }));
        else setImages((list) => [...list, { url, alt_text: form.name, color: "" }]);
      }
    });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!images.length) return setError("Add at least one photo.");
    if (!variants.length) return setError("Add at least one size and colour.");
    if (form.discount_price && Number(form.discount_price) >= Number(form.price)) return setError("The sale price must be lower than the price.");
    setError("");
    const { gst_percent, ...text } = form;
    run(async () => {
      const body = {
        ...text, ...flags, occasions,
        collection_id: form.collection_id || null, size_chart_id: form.size_chart_id || null, video_url: form.video_url || null,
        discount_price: form.discount_price || null, gst_rate: gst_percent === "" ? null : (Number(gst_percent) / 100).toFixed(4),
        style_tags: form.style_tags.split(",").map((s) => s.trim()).filter(Boolean),
        images: images.map((i) => ({ ...i, color: i.color || null })),
        variants: variants.map((v) => ({ ...v, price_override: v.price_override || null, quantity: Number(v.quantity), low_stock_threshold: Number(v.low_stock_threshold) })),
      };
      await (p ? api.put(`/admin/products/${p.id}`, body) : api.post("/admin/products", body));
      onSaved();
    }, "Product saved.");
  };

  const small = "input-luxury px-2.5 py-2 text-sm";
  return (
    <form onSubmit={submit}>
      <button type="button" onClick={onClose} className="mb-4 inline-flex items-center gap-2 text-[15px]"><ArrowLeft className="h-4 w-4" /> All products</button>
      <AdminHead title={p ? p.name : "New product"}>
        <button disabled={busy || !categories} className="btn-luxury btn-small">{busy ? "Working…" : "Save product"}</button>
      </AdminHead>
      {error && <p role="alert" className="mb-5 border-l-2 border-clay bg-clay/5 px-4 py-3 text-clay">{error}</p>}
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          <Panel title="Description">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField className="sm:col-span-2" label="Name" required minLength={2} maxLength={180} {...bind("name")} />
              <TextField label="SKU" required minLength={2} maxLength={64} {...bind("sku")} />
              <TextField label="Brand" required {...bind("brand")} />
              <TextArea className="sm:col-span-2" label="Description" required minLength={10} {...bind("description")} />
              <TextArea label="Fabric" rows={3} {...bind("fabric_details")} />
              <TextArea label="Care" rows={3} {...bind("care_instructions")} />
            </div>
          </Panel>

          <Panel title="Photos and video">
            <ul className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {images.map((img, i) => (
                <li key={img.url + i}>
                  <div className="relative">
                    <img src={mediaUrl(img.url)} alt={img.alt_text} className="aspect-[3/4] w-full object-cover" />
                    <span className="absolute right-0 top-0 flex bg-white">
                      {i > 0 && <button type="button" aria-label="Move earlier" onClick={() => setImages((l) => { const n = [...l]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })} className="p-2"><ArrowUp className="h-3.5 w-3.5 -rotate-90" /></button>}
                      <button type="button" aria-label="Remove photo" onClick={() => setImages((l) => l.filter((_, n) => n !== i))} className="p-2"><X className="h-3.5 w-3.5" /></button>
                    </span>
                    {i === 0 && <span className="absolute bottom-0 left-0 bg-white px-2 py-0.5 text-xs">Main</span>}
                  </div>
                  <input aria-label="Colour in this photo" placeholder="Colour (optional)" value={img.color} onChange={(e) => setImages((l) => l.map((x, n) => (n === i ? { ...x, color: e.target.value } : x)))} className={`${small} mt-1.5`} />
                </li>
              ))}
            </ul>
            <label className="btn-outline-luxury btn-small cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-gold-dark">
              Upload photos or a video
              <input type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" className="sr-only" onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
            </label>
            {form.video_url && <p className="mt-3 text-sm">Video added. <TextButton onClick={() => setForm({ ...form, video_url: "" })}>Remove it</TextButton></p>}
          </Panel>

          <Panel title="Sizes, colours and stock">
            {variants.length > 0 && (
              <div className="-mx-5 mb-5 overflow-x-auto px-5">
                <table className="w-full min-w-[38rem] text-left text-sm">
                  <thead><tr className="text-taupe">{["Size", "Colour", "Swatch", "In stock", "Warn at", "Own price (₹)", ""].map((h) => <th key={h} className="pb-2 pr-2 font-normal">{h}</th>)}</tr></thead>
                  <tbody>
                    {variants.map((v, i) => (
                      <tr key={v.id ?? `new-${i}`}>
                        <td className="pb-2 pr-2"><input aria-label="Size" required value={v.size} onChange={(e) => setVariant(i, { size: e.target.value })} className={small} /></td>
                        <td className="pb-2 pr-2"><input aria-label="Colour" required value={v.color} onChange={(e) => setVariant(i, { color: e.target.value })} className={small} /></td>
                        <td className="pb-2 pr-2"><input aria-label="Swatch colour" type="color" value={v.color_hex} onChange={(e) => setVariant(i, { color_hex: e.target.value })} className="h-9 w-12 border border-sand bg-white p-1" /></td>
                        <td className="pb-2 pr-2"><input aria-label="In stock" type="number" min={0} required value={v.quantity} onChange={(e) => setVariant(i, { quantity: e.target.value })} className={small} /></td>
                        <td className="pb-2 pr-2"><input aria-label="Warn at" type="number" min={0} required value={v.low_stock_threshold} onChange={(e) => setVariant(i, { low_stock_threshold: e.target.value })} className={small} /></td>
                        <td className="pb-2 pr-2"><input aria-label="Own price" type="number" min={1} step="0.01" placeholder="Same" value={v.price_override} onChange={(e) => setVariant(i, { price_override: e.target.value })} className={small} /></td>
                        <td className="pb-2"><button type="button" aria-label={`Remove ${v.color} ${v.size}`} onClick={() => setVariants((r) => r.filter((_, n) => n !== i))} className="p-2"><X className="h-4 w-4" /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex flex-wrap items-end gap-3 bg-ivory p-4">
              <TextField className="min-w-[10rem] flex-1" label="Sizes, separated by commas" value={adding.sizes} onChange={(e) => setAdding({ ...adding, sizes: e.target.value })} />
              <TextField className="w-36" label="Colour" value={adding.color} onChange={(e) => setAdding({ ...adding, color: e.target.value })} />
              <label className="text-sm font-medium">Swatch<input type="color" value={adding.hex} onChange={(e) => setAdding({ ...adding, hex: e.target.value })} className="mt-1.5 block h-[50px] w-14 border border-sand bg-white p-1" /></label>
              <TextField className="w-24" label="Stock each" type="number" min={0} value={adding.quantity} onChange={(e) => setAdding({ ...adding, quantity: e.target.value })} />
              <button type="button" onClick={addVariants} className="btn-outline-luxury">Add</button>
            </div>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Price">
            <div className="grid grid-cols-2 gap-4">
              <TextField label="Price (₹)" type="number" min={1} step="0.01" required {...bind("price")} />
              <TextField label="Sale price (₹)" type="number" min={1} step="0.01" {...bind("discount_price")} />
              <TextField className="col-span-2" label="GST (%)" type="number" min={0} max={40} step="0.01" hint="Leave empty for clothing, and the rate follows the price of each piece." {...bind("gst_percent")} />
            </div>
          </Panel>
          <Panel title="Where it belongs">
            <div className="space-y-4">
              <SelectField label="Category" required {...bind("category_id")}><option value="">Choose</option>{categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</SelectField>
              <SelectField label="Collection" {...bind("collection_id")}><option value="">None</option>{collections?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</SelectField>
              <SelectField label="Size chart" {...bind("size_chart_id")}><option value="">None, one size</option>{charts?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</SelectField>
              <div className="grid grid-cols-2 gap-4">
                <SelectField label="Department" {...bind("gender")}>{["women", "men", "kids", "unisex"].map((g) => <option key={g} value={g}>{statusLabel(g)}</option>)}</SelectField>
                <SelectField label="Outfit slot" {...bind("outfit_slot")}>{SLOTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</SelectField>
              </div>
            </div>
          </Panel>
          <Panel title="Styling">
            <div className="mb-4 flex flex-wrap gap-2">
              {OCCASIONS.map((o) => <button key={o} type="button" aria-pressed={occasions.includes(o)} onClick={() => setOccasions((l) => (l.includes(o) ? l.filter((x) => x !== o) : [...l, o]))} className="chip px-3">{statusLabel(o)}</button>)}
            </div>
            <TextField label="Style words, separated by commas" placeholder="minimalist, luxury" {...bind("style_tags")} />
          </Panel>
          <Panel title="Show it as">
            {FLAGS.map(([key, label]) => <Checkbox key={key} label={label} checked={flags[key]} onChange={(on) => setFlags({ ...flags, [key]: on })} />)}
          </Panel>
        </div>
      </div>
    </form>
  );
};
