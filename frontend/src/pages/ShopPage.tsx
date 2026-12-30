import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { LayoutGrid, List, SlidersHorizontal, X } from "lucide-react";
import { OCCASIONS } from "../lib/catalog";
import { formatINR, plural, statusLabel } from "../lib/format";
import { useApi, useTitle } from "../lib/hooks";
import type { Category, Facets, Product } from "../types";
import { Checkbox, SelectField, TextField } from "../components/ui/Field";
import { EmptyState, ErrorState } from "../components/ui/EmptyState";
import { Modal } from "../components/ui/Modal";
import { ProductGrid } from "../components/ui/ProductCard";
import { PageHead } from "../components/ui/Section";
import { ProductGridSkeleton } from "../components/ui/Skeleton";

interface Results {
  items: Product[];
  total: number;
  page: number;
  pages: number;
}

const SORTS = [
  ["newest", "Newest"],
  ["popular", "Most popular"],
  ["rating", "Best rated"],
  ["price_asc", "Price, low to high"],
  ["price_desc", "Price, high to low"],
];
const OCCASION_TITLES: Record<string, string> = { casual: "Everyday", office: "For the office", party: "For a party", wedding: "For a wedding", vacation: "For a holiday" };
const DEPARTMENTS: Record<string, string> = { women: "Women", men: "Men", kids: "Kids" };
const FLAGS: Record<string, string> = { on_sale: "On sale", in_stock: "In stock", featured: "Featured", best_seller: "Best sellers", trending: "Trending", new_arrival: "New" };

export const ShopPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [layout, setLayout] = useState<"grid" | "list">(() => (localStorage.getItem("luxora_layout") === "list" ? "list" : "grid"));
  const { data: categories } = useApi<Category[]>("/catalog/categories");
  const { data: facets } = useApi<Facets>("/catalog/facets");
  const get = (key: string) => params.get(key) || "";

  const query = new URLSearchParams(params);
  query.set("page_size", "12");
  const { data, error, loading, reload } = useApi<Results>(`/catalog/products?${query}`);

  const setMany = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) value ? next.set(key, value) : next.delete(key);
    if (!("page" in changes)) next.delete("page");
    setParams(next, { preventScrollReset: true });
  };
  const set = (key: string, value: string) => setMany({ [key]: value });
  const toggle = (key: string, value: string) => set(key, get(key) === value ? "" : value);

  const category = categories?.find((c) => c.slug === get("category"));
  const collection = facets?.collections.find((c) => c.slug === get("collection"));
  const title = get("q")
    ? `“${get("q")}”`
    : category?.name ??
      collection?.name ??
      (get("category") === "new-arrivals" ? "New arrivals" : get("category") === "sale" || get("on_sale") ? "Sale" : "");
  const heading = title || DEPARTMENTS[get("gender")] || OCCASION_TITLES[get("occasion")] || "The collection";
  useTitle(heading);

  const active: [string, string][] = [];
  if (get("q")) active.push(["q", `Search: ${get("q")}`]);
  if (get("category")) active.push(["category", category?.name ?? statusLabel(get("category").replace(/-/g, " "))]);
  if (get("collection")) active.push(["collection", collection?.name ?? get("collection")]);
  if (get("gender")) active.push(["gender", DEPARTMENTS[get("gender")] ?? get("gender")]);
  if (get("occasion")) active.push(["occasion", statusLabel(get("occasion"))]);
  if (get("brand")) active.push(["brand", get("brand")]);
  if (get("size")) active.push(["size", `Size ${get("size")}`]);
  if (get("color")) active.push(["color", get("color")]);
  if (get("min_price")) active.push(["min_price", `From ${formatINR(get("min_price"))}`]);
  if (get("max_price")) active.push(["max_price", `Up to ${formatINR(get("max_price"))}`]);
  for (const [key, label] of Object.entries(FLAGS)) if (get(key) === "true") active.push([key, label]);

  const goToPage = (page: number) => {
    set("page", page > 1 ? String(page) : "");
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="page min-h-[70vh]">
      <PageHead title={heading}>{category?.description}</PageHead>

      <nav aria-label="Categories" className="scroll-row -mx-4 flex gap-6 overflow-x-auto px-4 pb-4 text-[15px] sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
        <Link to="/shop" className={`shrink-0 pb-1 ${!get("category") ? "border-b border-obsidian" : "text-taupe hover:text-obsidian"}`}>
          Everything
        </Link>
        {categories?.map((c) => (
          <button key={c.id} onClick={() => set("category", c.slug)} className={`shrink-0 pb-1 ${get("category") === c.slug ? "border-b border-obsidian" : "text-taupe hover:text-obsidian"}`}>
            {c.name}
          </button>
        ))}
      </nav>

      <div className="sticky top-16 z-30 -mx-4 flex items-center justify-between gap-3 border-y border-beige bg-ivory px-4 py-2 sm:-mx-6 sm:px-6 lg:top-[4.75rem] lg:mx-0 lg:px-0">
        <button onClick={() => setFiltersOpen(true)} className="flex min-h-[2.75rem] items-center gap-2 text-[15px] hover:text-gold-dark">
          <SlidersHorizontal className="h-4 w-4" strokeWidth={1.5} /> Filter{active.length > 0 && ` (${active.length})`}
        </button>
        <p className="text-[15px] text-taupe max-sm:hidden" role="status">
          {data && plural(data.total, "piece")}
        </p>
        <div className="flex items-center gap-1">
          <select aria-label="Sort by" value={get("sort") || "newest"} onChange={(e) => set("sort", e.target.value === "newest" ? "" : e.target.value)} className="min-h-[2.75rem] bg-transparent pr-1 text-right text-[15px]">
            {SORTS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {(["grid", "list"] as const).map((mode) => {
            const Icon = mode === "grid" ? LayoutGrid : List;
            return (
              <button
                key={mode}
                aria-label={`Show as a ${mode}`}
                aria-pressed={layout === mode}
                onClick={() => {
                  setLayout(mode);
                  localStorage.setItem("luxora_layout", mode);
                }}
                className={`p-2.5 ${layout === mode ? "" : "text-taupe/60 hover:text-obsidian"}`}
              >
                <Icon className="h-[18px] w-[18px]" strokeWidth={1.5} />
              </button>
            );
          })}
        </div>
      </div>

      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-5">
          {active.map(([key, label]) => (
            <button key={key} onClick={() => set(key, "")} aria-label={`Remove filter ${label}`} className="chip min-h-[2.25rem] px-3">
              {label} <X className="h-3.5 w-3.5" />
            </button>
          ))}
          <button onClick={() => setParams({})} className="px-2 text-sm underline underline-offset-4">
            Clear all
          </button>
        </div>
      )}

      <div className={`py-8 transition-opacity ${loading && data ? "opacity-50" : ""}`} aria-busy={loading}>
        {error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : !data ? (
          <ProductGridSkeleton />
        ) : data.items.length ? (
          <ProductGrid products={data.items} layout={layout} />
        ) : (
          <EmptyState title="No pieces match" description="Remove a filter or two, or ask the stylist to find something close.">
            <div className="flex flex-wrap justify-center gap-3">
              <button onClick={() => setParams({})} className="btn-luxury">
                Clear filters
              </button>
              <Link to="/stylist" className="btn-outline-luxury">
                Ask the stylist
              </Link>
            </div>
          </EmptyState>
        )}
      </div>

      {data && data.pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-center gap-1 pb-6">
          {Array.from({ length: data.pages }, (_, i) => i + 1).map((n) => (
            <button key={n} onClick={() => goToPage(n)} aria-current={n === data.page ? "page" : undefined} aria-label={`Page ${n}`} className={`h-11 w-11 ${n === data.page ? "bg-obsidian text-ivory" : "hover:bg-cream"}`}>
              {n}
            </button>
          ))}
        </nav>
      )}

      <Modal open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filter" maxWidth="max-w-2xl">
        <div className="space-y-8">
          <Group title="Department">
            {Object.entries(DEPARTMENTS).map(([value, label]) => (
              <Chip key={value} on={get("gender") === value} onClick={() => toggle("gender", value)}>
                {label}
              </Chip>
            ))}
          </Group>
          <Group title="Size">
            {facets?.sizes.map((s) => (
              <Chip key={s} on={get("size") === s} onClick={() => toggle("size", s)}>
                {s}
              </Chip>
            ))}
          </Group>
          <Group title="Colour">
            {facets?.colors.map((c) => (
              <Chip key={c.name} on={get("color") === c.name} onClick={() => toggle("color", c.name)}>
                <span className="h-3.5 w-3.5 rounded-full border border-obsidian/20" style={{ backgroundColor: c.hex }} />
                {c.name}
              </Chip>
            ))}
          </Group>
          <Group title="Occasion">
            {OCCASIONS.filter((o) => !facets || facets.occasions.includes(o)).map((o) => (
              <Chip key={o} on={get("occasion") === o} onClick={() => toggle("occasion", o)}>
                {statusLabel(o)}
              </Chip>
            ))}
          </Group>
          {facets && <PriceRange facets={facets} min={get("min_price")} max={get("max_price")} onChange={(min_price, max_price) => setMany({ min_price, max_price })} />}
          <div className="grid gap-5 sm:grid-cols-2">
            <SelectField label="Collection" value={get("collection")} onChange={(e) => set("collection", e.target.value)}>
              <option value="">All collections</option>
              {facets?.collections.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </SelectField>
            <SelectField label="Brand" value={get("brand")} onChange={(e) => set("brand", e.target.value)}>
              <option value="">All brands</option>
              {facets?.brands.map((b) => <option key={b}>{b}</option>)}
            </SelectField>
          </div>
          <div className="flex flex-wrap gap-x-8">
            <Checkbox label="In stock only" checked={get("in_stock") === "true"} onChange={(on) => set("in_stock", on ? "true" : "")} />
            <Checkbox label="On sale" checked={get("on_sale") === "true"} onChange={(on) => set("on_sale", on ? "true" : "")} />
          </div>
        </div>
        <div className="sticky bottom-0 -mx-5 -mb-6 mt-8 flex gap-3 border-t border-beige bg-ivory px-5 py-4 sm:-mx-8 sm:px-8">
          <button onClick={() => setParams({})} className="btn-outline-luxury flex-1">
            Clear all
          </button>
          <button onClick={() => setFiltersOpen(false)} className="btn-luxury flex-1">
            Show {data ? plural(data.total, "piece") : "pieces"}
          </button>
        </div>
      </Modal>
    </div>
  );
};

const Group: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <fieldset>
    <legend className="mb-3 font-medium">{title}</legend>
    <div className="flex flex-wrap gap-2">{children}</div>
  </fieldset>
);

const Chip: React.FC<{ on: boolean; onClick: () => void; children: React.ReactNode }> = ({ on, onClick, children }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className="chip">
    {children}
  </button>
);

const PriceRange: React.FC<{ facets: Facets; min: string; max: string; onChange: (min: string, max: string) => void }> = ({ facets, min, max, onChange }) => {
  const [low, setLow] = useState(min);
  const [high, setHigh] = useState(max);
  const latest = useRef(onChange);
  latest.current = onChange;

  useEffect(() => setLow(min), [min]);
  useEffect(() => setHigh(max), [max]);
  useEffect(() => {
    if (low === min && high === max) return;
    const id = setTimeout(() => latest.current(low, high), 500);
    return () => clearTimeout(id);
  }, [low, high, min, max]);

  return (
    <fieldset>
      <legend className="mb-3 font-medium">Price</legend>
      <div className="grid max-w-md grid-cols-2 gap-4">
        <TextField label="From (₹)" type="number" min={0} inputMode="numeric" placeholder={String(Math.floor(facets.min_price))} value={low} onChange={(e) => setLow(e.target.value)} />
        <TextField label="To (₹)" type="number" min={0} inputMode="numeric" placeholder={String(Math.ceil(facets.max_price))} value={high} onChange={(e) => setHigh(e.target.value)} />
      </div>
    </fieldset>
  );
};
