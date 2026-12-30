import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Plus, X } from "lucide-react";
import { api, mediaUrl } from "../lib/api";
import { canBuy, isOneSize, OCCASIONS, productColors, sortSizes, variantPrice } from "../lib/catalog";
import { formatINR, plural, statusLabel } from "../lib/format";
import { useAction, useApi, useTitle } from "../lib/hooks";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useToast } from "../context/ToastContext";
import type { Product } from "../types";
import { SavedOutfits, shareLink } from "../components/product/SavedOutfits";
import { SelectField, TextField } from "../components/ui/Field";
import { Modal } from "../components/ui/Modal";
import { Skeleton } from "../components/ui/Skeleton";

const SLOTS = [
  { key: "top", label: "Top", add: "Add a top" },
  { key: "bottom", label: "Bottom", add: "Add trousers or a skirt" },
  { key: "dress", label: "Dress", add: "Add a dress" },
  { key: "jacket", label: "Jacket", add: "Add a jacket" },
  { key: "accessory", label: "Accessory", add: "Add an accessory" },
];
const MAX_ACCESSORIES = 3;
const DRAFT = "luxora_outfit";

interface Piece {
  product: Product;
  color: string;
  size: string;
}

const start = (product: Product): Piece => ({
  product,
  color: (product.variants.find((v) => v.available_stock > 0) ?? product.variants[0])?.color ?? "",
  size: isOneSize(product) ? product.variants[0].size : "",
});
const variantOf = (p: Piece) => p.product.variants.find((v) => v.color === p.color && v.size === p.size);

/** A dress takes the place of a top and bottom, and each slot holds one piece, except accessories. */
export function placePiece(pieces: Piece[], piece: Piece): Piece[] {
  const slot = piece.product.outfit_slot;
  const others = pieces.filter((p) => p.product.id !== piece.product.id);
  if (slot === "accessory") {
    const accessories = others.filter((p) => p.product.outfit_slot === "accessory").slice(-(MAX_ACCESSORIES - 1));
    return [...others.filter((p) => p.product.outfit_slot !== "accessory"), ...accessories, piece];
  }
  const replaced = slot === "dress" ? ["dress", "top", "bottom"] : slot === "jacket" ? ["jacket"] : [slot, "dress"];
  return [...others.filter((p) => !replaced.includes(p.product.outfit_slot)), piece];
}

export const OutfitBuilderPage: React.FC = () => {
  useTitle("Outfit builder");
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addItems } = useCart();
  const { showToast } = useToast();
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [loading, setLoading] = useState(true);
  const [slot, setSlot] = useState("top");
  const [department, setDepartment] = useState("women");
  const [needSizes, setNeedSizes] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(0);
  const picker = useRef<HTMLElement>(null);

  // Start from the pieces in the link, or from the draft kept while signing in.
  const requested = params.get("pieces");
  useEffect(() => {
    let live = true;
    const draft: { id: string; color?: string; size?: string }[] = requested
      ? requested.split(",").slice(0, 6).map((id) => ({ id }))
      : JSON.parse(sessionStorage.getItem(DRAFT) || "[]");
    Promise.all(
      draft.map(({ id, color, size }) =>
        api.get<{ product: Product }>(`/catalog/products/${id}`).then(
          ({ product }) => ({ ...start(product), ...(color ? { color } : {}), ...(size ? { size } : {}) }),
          () => null,
        ),
      ),
    ).then((loaded) => {
      if (!live) return;
      const found = loaded.filter((p): p is Piece => !!p);
      setPieces(found.reduce<Piece[]>(placePiece, []));
      const gender = found.find((p) => p.product.gender !== "unisex")?.product.gender;
      if (gender) setDepartment(gender);
      setLoading(false);
      if (requested) setParams({}, { replace: true });
    });
    return () => {
      live = false;
    };
    // The link is read once; the canvas belongs to the shopper after that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loading) sessionStorage.setItem(DRAFT, JSON.stringify(pieces.map((p) => ({ id: p.product.id, color: p.color, size: p.size }))));
  }, [pieces, loading]);

  const { data: rail } = useApi<{ items: Product[] }>(`/catalog/products?slot=${slot}&gender=${department}&in_stock=true&sort=popular&page_size=120`);
  const options = useMemo(() => rail?.items.filter((p) => p.outfit_slot === slot && canBuy(p, user)) ?? [], [rail, slot, user]);
  const inSlot = (key: string) => pieces.filter((p) => p.product.outfit_slot === key);
  const total = pieces.reduce((sum, p) => sum + variantPrice(p.product, variantOf(p)), 0);
  const update = (id: string, change: Partial<Piece>) => setPieces((all) => all.map((p) => (p.product.id === id ? { ...p, ...change } : p)));

  const choose = (key: string) => {
    setSlot(key);
    if (window.innerWidth < 1024) picker.current?.scrollIntoView();
  };
  const ready = () => {
    const missing = pieces.some((p) => !variantOf(p));
    setNeedSizes(missing);
    if (missing) showToast("Choose a size for each piece first.", "info");
    return !missing;
  };
  const addAll = () => ready() && addItems(pieces.map((p) => ({ product_id: p.product.id, variant_id: variantOf(p)!.id, quantity: 1 })));
  const save = () => {
    if (!ready()) return;
    if (user) return setSaving(true);
    showToast("Sign in to save this outfit. It will still be here.", "info");
    navigate("/login", { state: { from: location.pathname } });
  };

  const tile = (key: string, className: string) => {
    const [piece] = inSlot(key);
    return piece ? (
      <Tile key={piece.product.id} piece={piece} className={className} active={slot === key} onSelect={() => choose(key)} onRemove={() => setPieces((all) => all.filter((p) => p !== piece))} />
    ) : (
      <EmptyTile key={key} label={SLOTS.find((s) => s.key === key)!.add} className={className} active={slot === key} onSelect={() => choose(key)} />
    );
  };
  const accessories = inSlot("accessory");
  const hasDress = inSlot("dress").length > 0;

  return (
    <div className="page">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 pt-10">
        <h1 className="text-4xl sm:text-5xl">Outfit builder</h1>
        {pieces.length > 0 && (
          <button onClick={() => setPieces([])} className="text-[15px] underline underline-offset-4">
            Clear the canvas
          </button>
        )}
      </div>

      <div className="grid gap-8 lg:grid-cols-[1.35fr_1fr] lg:gap-12">
        <section aria-label="Your outfit">
          {loading ? (
            <Skeleton className="aspect-square" />
          ) : (
            <div data-testid="canvas" className="grid h-[30rem] grid-cols-[1fr_1.35fr_0.8fr] gap-1.5 bg-cream p-1.5 sm:h-[40rem]">
              <div className="flex min-h-0">{tile("jacket", "flex-1")}</div>
              <div className="flex min-h-0 flex-col gap-1.5">
                {hasDress ? (
                  tile("dress", "flex-1")
                ) : (
                  <>
                    {tile("top", "flex-1 basis-0")}
                    {tile("bottom", "flex-[1.25] basis-0")}
                  </>
                )}
              </div>
              <div className="flex min-h-0 flex-col gap-1.5">
                {accessories.map((a) => (
                  <Tile key={a.product.id} piece={a} className="flex-1 basis-0" active={slot === "accessory"} onSelect={() => choose("accessory")} onRemove={() => setPieces((all) => all.filter((p) => p !== a))} />
                ))}
                {accessories.length < MAX_ACCESSORIES && <EmptyTile label={SLOTS[4].add} className="flex-1 basis-0" active={slot === "accessory" && !accessories.length} onSelect={() => choose("accessory")} />}
              </div>
            </div>
          )}

          {pieces.length > 0 && (
            <>
              <ul className="mt-6 divide-y divide-beige border-y border-beige">
                {pieces.map((p) => {
                  const sizes = sortSizes(p.product.variants.filter((v) => v.color === p.color && v.available_stock > 0).map((v) => v.size));
                  return (
                    <li key={p.product.id} className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-2 py-4 sm:grid-cols-[1.4fr_auto_9rem_6rem]">
                      <span>{p.product.name}</span>
                      <span className="flex gap-2 justify-self-end sm:justify-self-start">
                        {productColors(p.product).map((c) => (
                          <button key={c.name} onClick={() => update(p.product.id, { color: c.name, size: isOneSize(p.product) ? p.size : p.product.variants.some((v) => v.color === c.name && v.size === p.size && v.available_stock > 0) ? p.size : "" })} aria-label={`${p.product.name} in ${c.name}`} aria-pressed={c.name === p.color} className={`h-7 w-7 rounded-full p-0.5 ring-1 ${c.name === p.color ? "ring-2 ring-obsidian" : "ring-sand"}`}>
                            <span className="block h-full w-full rounded-full border border-obsidian/15" style={{ backgroundColor: c.hex }} />
                          </button>
                        ))}
                      </span>
                      {isOneSize(p.product) ? (
                        <span className="text-sm text-taupe">One size</span>
                      ) : (
                        <select aria-label={`Size of ${p.product.name}`} value={p.size} onChange={(e) => update(p.product.id, { size: e.target.value })} className={`input-luxury px-3 py-2 text-sm ${needSizes && !p.size ? "border-clay ring-1 ring-clay" : ""}`}>
                          <option value="">Size</option>
                          {sizes.map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                      )}
                      <span className="text-right tabular-nums">{formatINR(variantPrice(p.product, variantOf(p)))}</span>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-5 py-6">
                <p className="text-lg">
                  {plural(pieces.length, "piece")}, <strong data-testid="outfit-total" className="font-medium tabular-nums">{formatINR(total)}</strong>
                </p>
                <div className="flex flex-wrap gap-3">
                  <button onClick={save} className="btn-outline-luxury">Save and share</button>
                  <button onClick={addAll} className="btn-luxury">Add all to bag</button>
                </div>
              </div>
            </>
          )}
        </section>

        <section ref={picker} aria-label="Choose pieces" className="scroll-mt-20">
          <div role="group" aria-label="Department" className="mb-4 flex gap-6 text-[15px]">
            {["women", "men", "kids"].map((d) => (
              <button key={d} aria-pressed={department === d} onClick={() => setDepartment(d)} className={`pb-1 ${department === d ? "border-b border-obsidian" : "text-taupe"}`}>
                {statusLabel(d)}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Kind of piece" className="mb-5 flex flex-wrap gap-2">
            {SLOTS.map((s) => (
              <button key={s.key} aria-pressed={slot === s.key} onClick={() => setSlot(s.key)} className="chip px-3">
                {s.label}
              </button>
            ))}
          </div>
          <div className="lg:max-h-[42rem] lg:overflow-y-auto lg:pr-2">
            {!rail ? (
              <div className="grid grid-cols-3 gap-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="aspect-[3/4]" />)}</div>
            ) : options.length ? (
              <ul className="grid grid-cols-2 gap-x-2 gap-y-5 sm:grid-cols-3">
                {options.map((p) => {
                  const on = pieces.some((x) => x.product.id === p.id);
                  return (
                    <li key={p.id}>
                      <button data-testid="rail-item" aria-pressed={on} onClick={() => setPieces((all) => (on ? all.filter((x) => x.product.id !== p.id) : placePiece(all, start(p))))} className="group w-full text-left">
                        <span className={`block overflow-hidden ${on ? "outline outline-2 outline-offset-2 outline-obsidian" : ""}`}>
                          <img src={mediaUrl(p.images[0]?.url)} alt="" loading="lazy" className="aspect-[3/4] w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
                        </span>
                        <span className="mt-2 block text-sm leading-snug">{p.name}</span>
                        <span className="block text-sm text-taupe">{formatINR(p.effective_price)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="py-10 text-taupe">Nothing of this kind is in stock here. Try another department.</p>
            )}
          </div>
        </section>
      </div>

      {user && (
        <section className="mt-16 border-t border-beige pt-12">
          <h2 className="mb-6 text-3xl">Saved outfits</h2>
          <SavedOutfits version={saved} />
        </section>
      )}
      <SaveDialog
        open={saving}
        pieces={pieces}
        onClose={() => setSaving(false)}
        onSaved={() => setSaved((n) => n + 1)}
      />
    </div>
  );
};

const Tile: React.FC<{ piece: Piece; className: string; active: boolean; onSelect: () => void; onRemove: () => void }> = ({ piece, className, active, onSelect, onRemove }) => {
  const image = piece.product.images.find((i) => i.color?.toLowerCase() === piece.color.toLowerCase()) ?? piece.product.images[0];
  return (
    <motion.div layout initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.35 }} className={`relative min-h-0 min-w-0 overflow-hidden ${className}`}>
      <button onClick={onSelect} aria-label={`Replace ${piece.product.name}`} className="block h-full w-full">
        <img src={mediaUrl(image?.url)} alt={piece.product.name} className="h-full w-full object-cover" />
        <span className={`absolute inset-x-0 bottom-0 h-1 ${active ? "bg-obsidian" : ""}`} />
      </button>
      <AnimatePresence>
        <button onClick={onRemove} aria-label={`Take off ${piece.product.name}`} className="absolute right-0 top-0 bg-ivory p-2.5 hover:bg-obsidian hover:text-ivory">
          <X className="h-3.5 w-3.5" />
        </button>
      </AnimatePresence>
    </motion.div>
  );
};

const EmptyTile: React.FC<{ label: string; className: string; active: boolean; onSelect: () => void }> = ({ label, className, active, onSelect }) => (
  <button onClick={onSelect} className={`flex min-h-0 min-w-0 flex-col items-center justify-center gap-2 border p-2 text-center text-sm transition-colors hover:border-obsidian ${active ? "border-obsidian bg-ivory" : "border-dashed border-taupe/50 text-taupe"} ${className}`}>
    <Plus className="h-5 w-5" strokeWidth={1.2} />
    {label}
  </button>
);

const SaveDialog: React.FC<{ open: boolean; pieces: Piece[]; onClose: () => void; onSaved: () => void }> = ({ open, pieces, onClose, onSaved }) => {
  const [name, setName] = useState("");
  const [occasion, setOccasion] = useState("casual");
  const [token, setToken] = useState("");
  const { busy, run } = useAction();
  const { showToast } = useToast();
  useEffect(() => {
    if (open) setToken("");
  }, [open]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const items = pieces.map((p) => ({ product_id: p.product.id, variant_id: variantOf(p)!.id }));
      setToken((await api.post<{ share_token: string }>("/ai/outfits", { name, occasion, items, is_public: true })).share_token);
      onSaved();
    });
  };

  return (
    <Modal open={open} onClose={onClose} title={token ? "Outfit saved" : "Save this outfit"}>
      {token ? (
        <>
          <p className="mb-6">Anyone with the link can see the outfit and its prices. It does not show your name.</p>
          <button onClick={() => shareLink(`/look/${token}`, name, showToast)} className="btn-luxury">
            Share the link
          </button>
        </>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <TextField label="Name" required minLength={2} maxLength={120} placeholder="Friday dinner" value={name} onChange={(e) => setName(e.target.value)} />
          <SelectField label="For" value={occasion} onChange={(e) => setOccasion(e.target.value)}>
            {OCCASIONS.map((o) => (
              <option key={o} value={o}>
                {statusLabel(o)}
              </option>
            ))}
          </SelectField>
          <button disabled={busy} className="btn-luxury w-full">
            Save outfit
          </button>
        </form>
      )}
    </Modal>
  );
};
