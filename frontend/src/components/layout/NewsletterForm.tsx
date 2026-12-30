import React, { useState } from "react";
import { api } from "../../lib/api";
import { useAction } from "../../lib/hooks";

export const NewsletterForm: React.FC = () => {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState("");
  const { busy, run } = useAction();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => setDone((await api.post<{ message: string }>("/newsletter/subscribe", { email })).message));
  };

  if (done) return <p role="status" className="text-lg text-gold-soft">{done}</p>;
  return (
    <form onSubmit={submit} className="flex max-w-lg border-b border-ivory/50 focus-within:border-gold-soft">
      <input
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Email address"
        aria-label="Email address for the newsletter"
        className="min-w-0 flex-1 bg-transparent py-3 text-lg placeholder:text-ivory/50 focus:outline-none"
      />
      <button disabled={busy} className="px-2 text-sm font-medium hover:text-gold-soft disabled:opacity-50">
        Subscribe
      </button>
    </form>
  );
};
