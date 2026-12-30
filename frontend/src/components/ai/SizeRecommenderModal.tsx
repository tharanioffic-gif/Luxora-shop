import React, { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { useAction } from "../../lib/hooks";
import { useAuth } from "../../context/AuthContext";
import type { SizeChartRow } from "../../types";
import { Checkbox, SelectField, TextField } from "../ui/Field";
import { Modal } from "../ui/Modal";
import { SizeTable } from "./SizeTable";

interface Result {
  recommended_size: string;
  confidence: "High" | "Moderate" | "Low";
  fit_explanation: string;
  comparison: { measurement: string; yours: number; range: [number, number]; verdict: "within" | "below" | "above" }[];
  alternatives: { size: string; fit: string }[];
  size_chart: SizeChartRow[];
  disclaimer: string;
}

const EMPTY = { height_cm: "", weight_kg: "", chest_cm: "", waist_cm: "", hip_cm: "" };
type Measurements = typeof EMPTY;
const VERDICT = { within: "In range", below: "Below range", above: "Above range" };

export const SizeRecommenderModal: React.FC<{ open: boolean; onClose: () => void; productId: string; onSelectSize?: (size: string) => void }> = ({
  open,
  onClose,
  productId,
  onSelectSize,
}) => {
  const { user } = useAuth();
  const [body, setBody] = useState<Measurements>(EMPTY);
  const [fit, setFit] = useState("regular");
  const [remember, setRemember] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const { busy, run } = useAction();

  useEffect(() => {
    if (!open || !user) return;
    api.get<{ profile: Record<string, string | null> }>("/users/profile").then(
      ({ profile }) => {
        setBody((current) => Object.fromEntries(Object.keys(EMPTY).map((k) => [k, current[k as keyof Measurements] || profile[k] || ""])) as Measurements);
        if (profile.preferred_fit) setFit(profile.preferred_fit);
      },
      () => undefined,
    );
  }, [open, user]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const numbers = Object.fromEntries(Object.entries(body).filter(([, v]) => v).map(([k, v]) => [k, Number(v)]));
      setResult(await api.post<Result>("/ai/size-recommend", { product_id: productId, preferred_fit: fit, ...numbers }));
      if (remember) await api.put("/users/profile", { ...body, preferred_fit: fit });
    });
  };

  const field = (key: keyof Measurements, label: string, required = false) => (
    <TextField label={label} type="number" step="0.1" min={8} max={260} inputMode="decimal" required={required} value={body[key]} onChange={(e) => setBody({ ...body, [key]: e.target.value })} />
  );

  return (
    <Modal open={open} onClose={onClose} title="Find your size" maxWidth="max-w-2xl">
      {result && (
        <section aria-live="polite" className="mb-8 border-b border-beige pb-8">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="text-taupe">We suggest</p>
              <p data-testid="recommended-size" className="font-serif text-6xl">
                {result.recommended_size}
              </p>
              <p className="mt-1 text-sm text-taupe">{result.confidence} confidence</p>
            </div>
            {onSelectSize && (
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    onSelectSize(result.recommended_size);
                    onClose();
                  }}
                  className="btn-luxury"
                >
                  Choose size {result.recommended_size}
                </button>
              </div>
            )}
          </div>
          <p className="mt-5">{result.fit_explanation}</p>
          {result.alternatives.length > 0 && <p className="mt-2 text-taupe">Or try {result.alternatives.map((a) => `${a.size} for a ${a.fit.toLowerCase()}`).join(", ")}.</p>}
          <table className="mt-6 w-full text-left text-[15px]">
            <thead className="border-b border-obsidian">
              <tr>
                {["", "You", `Size ${result.recommended_size}`, ""].map((h, i) => (
                  <th key={i} scope="col" className="py-2 pr-3 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {result.comparison.map((c) => (
                <tr key={c.measurement} className="border-b border-beige">
                  <th scope="row" className="py-2 pr-3 font-normal">
                    {c.measurement}
                  </th>
                  <td className="py-2 pr-3">{c.yours}</td>
                  <td className="py-2 pr-3">
                    {c.range[0]}–{c.range[1]}
                  </td>
                  <td className={`py-2 ${c.verdict === "within" ? "text-moss" : "text-clay"}`}>{VERDICT[c.verdict]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <details className="mt-5">
            <summary className="cursor-pointer underline underline-offset-4">Compare with the full size chart</summary>
            <div className="pt-4">
              <SizeTable rows={result.size_chart} highlight={result.recommended_size} />
            </div>
          </details>
          <p className="mt-5 text-sm text-taupe">{result.disclaimer}</p>
        </section>
      )}

      <form onSubmit={submit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          {field("height_cm", "Height (cm)", true)}
          {field("weight_kg", "Weight (kg)", true)}
          <SelectField label="How you like it to fit" value={fit} onChange={(e) => setFit(e.target.value)}>
            <option value="slim">Slim</option>
            <option value="regular">Regular</option>
            <option value="relaxed">Relaxed</option>
            <option value="oversized">Oversized</option>
          </SelectField>
        </div>
        <p className="text-taupe">Add body measurements if you have them. They make the advice more reliable.</p>
        <div className="grid grid-cols-3 gap-4">
          {field("chest_cm", "Chest (cm)")}
          {field("waist_cm", "Waist (cm)")}
          {field("hip_cm", "Hip (cm)")}
        </div>
        {user && <Checkbox label="Remember my measurements" checked={remember} onChange={setRemember} />}
        <button disabled={busy} className={result ? "btn-outline-luxury w-full" : "btn-luxury w-full"}>
          {result ? "Work it out again" : "Find my size"}
        </button>
      </form>
    </Modal>
  );
};
