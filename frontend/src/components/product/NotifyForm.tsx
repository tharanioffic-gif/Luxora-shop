import React, { useState } from "react";
import { api } from "../../lib/api";
import { useAction } from "../../lib/hooks";
import { useAuth } from "../../context/AuthContext";

type Target = { alert_type: "collection_launch"; collection_id: string } | { alert_type: "back_in_stock"; product_id: string; variant_id?: string };

export const NotifyForm: React.FC<{ target: Target; label: string }> = ({ target, label }) => {
  const { user } = useAuth();
  const [email, setEmail] = useState(user?.email ?? "");
  const [done, setDone] = useState("");
  const { busy, run } = useAction();
  if (done) return <p role="status" className="border-l-2 border-moss bg-moss/10 px-4 py-3">{done}</p>;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => setDone((await api.post<{ message: string }>("/collections/notify-me", { email, ...target })).message));
      }}
      className="flex flex-col gap-2 sm:flex-row"
    >
      <input type="email" required autoComplete="email" aria-label="Your email address" placeholder="Email address" value={email} onChange={(e) => setEmail(e.target.value)} className="input-luxury flex-1" />
      <button disabled={busy} className="btn-outline-luxury whitespace-nowrap">
        {label}
      </button>
    </form>
  );
};
