import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import { api } from "../lib/api";
import { OCCASIONS } from "../lib/catalog";
import { statusLabel } from "../lib/format";
import { useAction, useApi, useTitle } from "../lib/hooks";
import type { Product } from "../types";
import { ErrorState } from "../components/ui/EmptyState";
import { ProductGrid } from "../components/ui/ProductCard";
import { PageLoader } from "../components/ui/Skeleton";

interface Result {
  preferred_style: string;
  aesthetic: string;
  profile_summary: string;
  recommended_products: Product[];
}
interface Answers {
  preferred_style: string;
  preferred_colors: string[];
  occasions: string[];
  budget_range: string;
  preferred_fit: string;
  aesthetic: string;
}
interface Question {
  key: keyof Answers;
  ask: string;
  note?: string;
  many?: boolean;
  options: { value: string; label: string; note?: string; hex?: string }[];
}

const STYLES: [string, string][] = [
  ["Minimalist", "Clean lines, nothing extra"],
  ["Casual", "Soft, easy, every day"],
  ["Streetwear", "Loose shapes and layers"],
  ["Luxury", "Rich fabric, quiet detail"],
  ["Chic", "Polished with an edge"],
  ["Vintage", "Shapes from another decade"],
  ["Feminine", "Drape, movement, softness"],
  ["Formal", "Structure and tailoring"],
];
const styles = STYLES.map(([value, note]) => ({ value, label: value, note }));
const COLORS = [
  ["Ivory", "#F4EFE4"], ["Black", "#111111"], ["Beige", "#D9C7A9"], ["Champagne", "#E3CFA4"],
  ["Gold", "#B89552"], ["Charcoal", "#3A3A3C"], ["Cognac", "#8A4B25"], ["Navy", "#1F2A44"],
];

const QUESTIONS: Question[] = [
  { key: "preferred_style", ask: "Which of these sounds most like you?", options: styles },
  { key: "preferred_colors", ask: "Which colours do you reach for?", note: "Choose as many as you like.", many: true, options: COLORS.map(([value, hex]) => ({ value, label: value, hex })) },
  { key: "occasions", ask: "What do you dress for most?", note: "Choose as many as you like.", many: true, options: OCCASIONS.map((o) => ({ value: o, label: statusLabel(o) })) },
  {
    key: "budget_range",
    ask: "What would you spend on one piece?",
    options: [
      { value: "under-2500", label: "Up to ₹2,500" },
      { value: "2500-6000", label: "₹2,500 to ₹6,000" },
      { value: "6000-15000", label: "₹6,000 to ₹15,000" },
      { value: "luxury-unlimited", label: "It depends on the piece" },
    ],
  },
  {
    key: "preferred_fit",
    ask: "How should clothes sit on you?",
    options: [
      { value: "slim", label: "Slim", note: "Close to the body" },
      { value: "regular", label: "Regular", note: "Neither tight nor loose" },
      { value: "relaxed", label: "Relaxed", note: "Room to move" },
      { value: "oversized", label: "Oversized", note: "Deliberately large" },
    ],
  },
  { key: "aesthetic", ask: "And when you dress up?", note: "This adds a second note to your profile.", options: styles },
];
const EMPTY: Answers = { preferred_style: "", preferred_colors: [], occasions: [], budget_range: "", preferred_fit: "", aesthetic: "" };

export const StyleQuizPage: React.FC = () => {
  useTitle("Style quiz");
  const { data, error, reload } = useApi<{ result: Result | null }>("/ai/quiz/latest");
  const [result, setResult] = useState<Result | null>(null);
  const [answers, setAnswers] = useState(EMPTY);
  const [step, setStep] = useState(0);
  const { busy, run } = useAction();
  useEffect(() => {
    if (data?.result) setResult(data.result);
  }, [data]);

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;

  if (result) {
    return (
      <div className="page">
        <div className="on-dark mt-8 bg-obsidian px-6 py-14 text-ivory sm:px-12 lg:py-20">
          <h1 className="max-w-3xl text-4xl leading-[1.1] sm:text-6xl">
            {result.preferred_style}
            {result.aesthetic !== result.preferred_style && <>, with a note of {result.aesthetic.toLowerCase()}</>}
          </h1>
          <p className="mt-5 max-w-xl text-lg text-ivory/75">{result.profile_summary}</p>
          <button
            onClick={() => {
              setResult(null);
              setAnswers(EMPTY);
              setStep(0);
            }}
            className="btn-gold mt-8"
          >
            Take it again
          </button>
        </div>
        <h2 className="mb-8 mt-14 text-3xl sm:text-4xl">Pieces that suit you</h2>
        <ProductGrid products={result.recommended_products} />
      </div>
    );
  }

  const q = QUESTIONS[step];
  const value = answers[q.key];
  const answered = Array.isArray(value) ? value.length > 0 : !!value;
  const last = step === QUESTIONS.length - 1;

  const pick = (option: string) => {
    if (q.many) {
      const list = value as string[];
      setAnswers({ ...answers, [q.key]: list.includes(option) ? list.filter((x) => x !== option) : [...list, option] });
      return;
    }
    setAnswers({ ...answers, [q.key]: option });
    if (!last) setTimeout(() => setStep((s) => (s === step ? s + 1 : s)), 250);
  };
  const finish = () => run(async () => setResult(await api.post<Result>("/ai/quiz", answers)));

  return (
    <div className="page flex min-h-[calc(100svh-9rem)] max-w-4xl flex-col py-10">
      <div className="flex items-center gap-5">
        <button onClick={() => setStep(step - 1)} disabled={step === 0} aria-label="Previous question" className="-ml-2.5 p-2.5 disabled:opacity-20">
          <ArrowLeft className="h-5 w-5" strokeWidth={1.4} />
        </button>
        <div role="progressbar" aria-valuemin={1} aria-valuemax={QUESTIONS.length} aria-valuenow={step + 1} aria-label="Quiz progress" className="h-0.5 flex-1 bg-beige">
          <div className="h-full bg-obsidian transition-[width] duration-500" style={{ width: `${((step + 1) / QUESTIONS.length) * 100}%` }} />
        </div>
        <span className="text-sm text-taupe">
          {step + 1} of {QUESTIONS.length}
        </span>
      </div>
      <AnimatePresence mode="wait">
        <motion.fieldset key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.25 }} className="flex-1 py-12">
          <legend className="contents">
            <h1 className="text-4xl sm:text-6xl">{q.ask}</h1>
          </legend>
          {q.note && <p className="mt-3 text-taupe">{q.note}</p>}
          <div className="mt-10 grid gap-3 sm:grid-cols-2">
            {q.options.map((o) => {
              const on = Array.isArray(value) ? value.includes(o.value) : value === o.value;
              return (
                <button key={o.value} aria-pressed={on} onClick={() => pick(o.value)} className={`flex min-h-[4.5rem] items-center gap-4 border px-5 py-3 text-left transition-colors ${on ? "border-obsidian bg-obsidian text-ivory" : "border-sand hover:border-obsidian"}`}>
                  {o.hex && <span className="h-8 w-8 shrink-0 rounded-full border border-obsidian/20" style={{ backgroundColor: o.hex }} />}
                  <span>
                    <span className="block font-serif text-xl">{o.label}</span>
                    {o.note && <span className={`block text-[15px] ${on ? "text-ivory/70" : "text-taupe"}`}>{o.note}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </motion.fieldset>
      </AnimatePresence>
      <button disabled={!answered || busy} onClick={last ? finish : () => setStep(step + 1)} className="btn-luxury self-start">
        {last ? "See my style" : "Next"}
      </button>
    </div>
  );
};
