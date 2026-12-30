import React from "react";
import { Search } from "lucide-react";
import { statusLabel } from "../../lib/format";

export const AdminHead: React.FC<{ title: string; children?: React.ReactNode }> = ({ title, children }) => (
  <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
    <h1 className="text-3xl">{title}</h1>
    <div className="flex flex-wrap items-center gap-3">{children}</div>
  </div>
);

export const Panel: React.FC<{ title?: string; action?: React.ReactNode; className?: string; children: React.ReactNode }> = ({ title, action, className = "", children }) => (
  <section className={`min-w-0 border border-beige bg-white p-5 ${className}`}>
    {(title || action) && (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-sans text-base font-medium tracking-normal">{title}</h2>
        {action}
      </div>
    )}
    {children}
  </section>
);

export interface Column<T> {
  head: string;
  cell: (row: T) => React.ReactNode;
  right?: boolean;
}

export function Table<T extends object>({ rows, columns, empty = "Nothing here yet.", rowKey }: { rows: T[]; columns: Column<T>[]; empty?: string; rowKey: (row: T) => string }) {
  if (!rows.length) return <p className="py-8 text-taupe">{empty}</p>;
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full text-left text-[14.5px]">
        <thead>
          <tr className="border-b border-sand text-taupe">
            {columns.map((c, i) => (
              <th key={i} scope="col" className={`whitespace-nowrap py-2.5 pr-4 font-normal ${c.right ? "text-right" : ""}`}>{c.head}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} className="border-b border-beige/60 last:border-0">
              {columns.map((c, i) => (
                <td key={i} className={`py-3 pr-4 align-top ${c.right ? "text-right tabular-nums" : ""}`}>{c.cell(r)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const GOOD = ["delivered", "active", "completed", "processed", "paid", "visible", "refunded"];
const BAD = ["cancelled", "failed", "rejected", "hidden", "suspended", "removed", "reported"];

export const Status: React.FC<{ value: string }> = ({ value }) => (
  <span className="inline-flex items-center gap-2 whitespace-nowrap">
    <span aria-hidden className={`h-2 w-2 rounded-full ${GOOD.includes(value) ? "bg-moss" : BAD.includes(value) ? "bg-clay" : "bg-gold"}`} />
    {statusLabel(value)}
  </span>
);

export const SearchBox: React.FC<{ label: string; onSearch: (q: string) => void }> = ({ label, onSearch }) => {
  const [value, setValue] = React.useState("");
  const latest = React.useRef(onSearch);
  latest.current = onSearch;
  React.useEffect(() => {
    const id = setTimeout(() => latest.current(value.trim()), 300);
    return () => clearTimeout(id);
  }, [value]);
  return (
    <label className="flex items-center gap-2 border border-sand px-3">
      <Search className="h-4 w-4 text-taupe" strokeWidth={1.5} />
      <input type="search" value={value} onChange={(e) => setValue(e.target.value)} aria-label={label} placeholder={label} className="w-52 bg-transparent py-2 text-[15px] focus:outline-none sm:w-64" />
    </label>
  );
};

export const TextButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ className = "", ...props }) => (
  <button type="button" {...props} className={`whitespace-nowrap underline underline-offset-4 hover:text-gold-dark disabled:opacity-40 ${className}`} />
);

/** Date inputs work in the browser's own time zone; the API works in UTC. */
export const toLocalInput = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
export const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : null);
