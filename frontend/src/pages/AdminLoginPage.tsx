import React, { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { errorMessage } from "../lib/api";
import { useTitle } from "../lib/hooks";
import { useAuth } from "../context/AuthContext";
import { TextField } from "../components/ui/Field";

export const AdminLoginPage: React.FC = () => {
  useTitle("Staff sign in");
  const { login, isAdmin, loading } = useAuth();
  const { state } = useLocation();
  const from = (state as { from?: string } | null)?.from;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!loading && isAdmin) return <Navigate to={from?.startsWith("/admin") ? from : "/admin"} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(email, password, true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-obsidian p-4">
      <div className="w-full max-w-md bg-ivory p-8 sm:p-10">
        <h1 className="mb-8 text-4xl">Staff sign in</h1>
        <form onSubmit={submit} className="space-y-5">
          {error && <p role="alert" className="border-l-2 border-clay bg-clay/5 px-4 py-3 text-clay">{error}</p>}
          <TextField label="Email" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          <TextField label="Password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button disabled={busy} className="btn-luxury w-full">{busy ? "Signing in…" : "Sign in"}</button>
        </form>
        {import.meta.env.DEV && (
          <button
            type="button"
            onClick={() => {
              setEmail("admin@luxora.fashion");
              setPassword("LuxoraAdmin@2026!");
            }}
            className="mt-6 w-full border border-dashed border-sand px-4 py-3 text-left text-sm text-taupe hover:border-obsidian"
          >
            Development only: fill in the demo administrator
          </button>
        )}
        <Link to="/" className="mt-6 inline-block text-[15px] underline underline-offset-4">Back to the shop</Link>
      </div>
    </main>
  );
};
