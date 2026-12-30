import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUp } from "lucide-react";
import { api, errorMessage, mediaUrl } from "../lib/api";
import { OCCASIONS } from "../lib/catalog";
import { formatINR, statusLabel } from "../lib/format";
import { useApi, useTitle } from "../lib/hooks";
import { useAuth } from "../context/AuthContext";
import type { ProductBrief } from "../types";

interface Reply {
  reply: string;
  provider: string;
  occasion: string | null;
  color_palette: string[];
  recommended_products: ProductBrief[];
  outfit_total: number | null;
}
interface Message {
  role: "user" | "assistant";
  text: string;
  answer?: Reply;
  failed?: boolean;
}

const IDEAS = ["What should I wear for a birthday party?", "Suggest a classy office outfit under ₹6,000", "Which top goes with the wide-leg trousers?", "What colours work for a winter wedding?"];
const STORE = "luxora_stylist";

const restore = (): Message[] => {
  try {
    return JSON.parse(sessionStorage.getItem(STORE) || "[]");
  } catch {
    return [];
  }
};

export const AIStylistPage: React.FC = () => {
  useTitle("Ask the stylist");
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [messages, setMessages] = useState<Message[]>(restore);
  const [text, setText] = useState("");
  const [occasion, setOccasion] = useState("");
  const [thinking, setThinking] = useState(false);
  const latest = useRef<HTMLLIElement>(null);
  const { data: history } = useApi<{ id: string; prompt: string }[]>(user && !messages.length ? "/ai/stylist/history" : null);
  const earlier = [...new Set(history?.map((h) => h.prompt))].slice(0, 4);

  useEffect(() => {
    sessionStorage.setItem(STORE, JSON.stringify(messages.slice(-20)));
    // Keep the newest question at the top, so its answer reads from the start.
    if (messages.length) latest.current?.scrollIntoView({ block: "start" });
  }, [messages, thinking]);

  const ask = useCallback(
    async (prompt: string) => {
      const question = prompt.trim();
      if (question.length < 2 || thinking) return;
      const past = messages.filter((m) => !m.failed).slice(-6).map(({ role, text: t }) => ({ role, text: t }));
      setMessages((m) => [...m, { role: "user", text: question }]);
      setText("");
      setThinking(true);
      try {
        const answer = await api.post<Reply>("/ai/stylist/chat", { prompt: question, occasion: occasion || undefined, history: past });
        setMessages((m) => [...m, { role: "assistant", text: answer.reply, answer }]);
      } catch (err) {
        setMessages((m) => [...m, { role: "assistant", text: errorMessage(err), failed: true }]);
      } finally {
        setThinking(false);
      }
    },
    [messages, occasion, thinking],
  );

  // A question handed over from another page is asked once, then removed from the address.
  const handed = params.get("ask");
  const sent = useRef("");
  useEffect(() => {
    if (!handed || sent.current === handed) return;
    sent.current = handed;
    setParams({}, { replace: true });
    ask(handed);
  }, [handed, ask, setParams]);

  return (
    <div className="page flex min-h-[calc(100svh-7rem)] max-w-4xl flex-col">
      <div className="flex flex-wrap items-end justify-between gap-4 pt-10">
        <h1 className="text-4xl sm:text-5xl">Ask the stylist</h1>
        {messages.length > 0 && (
          <button onClick={() => setMessages([])} className="text-[15px] underline underline-offset-4">
            Start again
          </button>
        )}
      </div>

      <div className="flex-1 py-8" aria-live="polite">
        {!messages.length && (
          <div className="max-w-2xl">
            <p className="text-lg text-taupe">Name the occasion, the budget or the piece you already own. Every suggestion is something we have in stock.</p>
            <ul className="mt-8 border-t border-sand">
              {IDEAS.map((idea) => (
                <li key={idea} className="border-b border-sand">
                  <button onClick={() => ask(idea)} className="w-full py-4 text-left font-serif text-xl hover:text-gold-dark sm:text-2xl">
                    {idea}
                  </button>
                </li>
              ))}
            </ul>
            {earlier.length > 0 && (
              <div className="mt-8">
                <h2 className="mb-3 text-xl">You asked before</h2>
                <div className="flex flex-wrap gap-2">
                  {earlier.map((prompt) => (
                    <button key={prompt} onClick={() => ask(prompt)} className="chip text-left">
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <ol className="space-y-9">
          {messages.map((m, i) =>
            m.role === "user" ? (
              <li key={i} ref={latest} className="ml-auto scroll-mt-28 w-fit max-w-[85%] bg-obsidian px-5 py-3 text-ivory">
                {m.text}
              </li>
            ) : (
              <li key={i} data-testid="stylist-reply">
                <p className={`max-w-2xl whitespace-pre-line text-lg leading-relaxed ${m.failed ? "text-clay" : ""}`}>{m.text}</p>
                {m.answer && <Suggestions answer={m.answer} />}
              </li>
            ),
          )}
          {thinking && (
            <li role="status" className="flex items-center gap-4 text-taupe">
              <span className="shimmer h-0.5 w-16" /> Looking through the rails
            </li>
          )}
        </ol>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
        className="sticky bottom-[3.75rem] z-20 -mx-4 border-t border-beige bg-ivory px-4 pb-4 pt-3 sm:-mx-6 sm:px-6 lg:bottom-0 lg:mx-0 lg:px-0 lg:pb-8"
      >
        <div role="group" aria-label="Occasion" className="scroll-row -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          {OCCASIONS.map((o) => (
            <button key={o} type="button" aria-pressed={occasion === o} onClick={() => setOccasion(occasion === o ? "" : o)} className="chip min-h-[2.25rem] shrink-0 px-3">
              {statusLabel(o)}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} aria-label="Your question" placeholder="A dinner on Saturday, under ₹8,000" className="input-luxury flex-1" />
          <button disabled={thinking || text.trim().length < 2} aria-label="Send" className="btn-luxury px-5">
            <ArrowUp className="h-5 w-5" strokeWidth={1.6} />
          </button>
        </div>
      </form>
    </div>
  );
};

const Suggestions: React.FC<{ answer: Reply }> = ({ answer }) => (
  <>
    {answer.recommended_products.length > 0 && (
      <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {answer.recommended_products.map((p) => (
          <li key={p.id}>
            <Link to={`/product/${p.slug}`} className="group block">
              <img src={mediaUrl(p.image_url)} alt="" className="aspect-[3/4] w-full object-cover" />
              <span className="mt-2 block text-[15px] group-hover:text-gold-dark">{p.name}</span>
              <span className="block text-[15px] text-taupe">{formatINR(p.effective_price)}</span>
            </Link>
          </li>
        ))}
      </ul>
    )}
    <div className="mt-5 flex flex-wrap items-center gap-x-8 gap-y-2 text-[15px]">
      {answer.outfit_total != null && (
        <>
          <span>The whole outfit is {formatINR(answer.outfit_total)}</span>
          <Link to={`/outfit-builder?pieces=${answer.recommended_products.map((p) => p.id).join(",")}`} className="link-line font-medium">
            Open in the outfit builder
          </Link>
        </>
      )}
      {answer.color_palette.length > 0 && <span className="text-taupe">Colours to wear with it: {answer.color_palette.join(", ").toLowerCase()}</span>}
    </div>
  </>
);
