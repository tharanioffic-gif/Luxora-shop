import React, { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api, errorMessage } from "../lib/api";
import { useTitle } from "../lib/hooks";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { TextField } from "../components/ui/Field";

const AuthShell: React.FC<{ title: string; note?: React.ReactNode; image?: string; children: React.ReactNode }> = ({ title, note, image = "/images/dress-editorial.webp", children }) => {
  useTitle(title);
  return (
    <div className="grid lg:min-h-[calc(100svh-7rem)] lg:grid-cols-2">
      <img src={image} alt="" className="hidden h-full max-h-[56rem] w-full object-cover object-top lg:block" />
      <div className="mx-auto flex w-full max-w-md flex-col justify-center px-4 py-12 sm:py-20">
        <h1 className="text-4xl sm:text-5xl">{title}</h1>
        {note && <p className="mt-3 text-taupe">{note}</p>}
        <div className="mt-8">{children}</div>
      </div>
    </div>
  );
};

/** Runs a form submit and shows the server's reason beside the form when it fails. */
function useForm(work: () => Promise<void>) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return { submit, busy, errorBox: error && <p role="alert" className="border-l-2 border-clay bg-clay/5 px-4 py-3 text-[15px] text-clay">{error}</p> };
}

function useReturnPath(): string {
  const { state } = useLocation();
  const from = (state as { from?: string } | null)?.from;
  return from?.startsWith("/") && !from.startsWith("//") ? from : "/account";
}

export const LoginPage: React.FC = () => {
  const { login, user, loading } = useAuth();
  const from = useReturnPath();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { submit, busy, errorBox } = useForm(async () => void (await login(email, password)));
  if (!loading && user) return <Navigate to={from} replace />;

  return (
    <AuthShell title="Sign in" note={<>New here? <Link to="/register" state={{ from }} className="text-obsidian underline underline-offset-4">Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-5">
        {errorBox}
        <TextField label="Email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <TextField label="Password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button disabled={busy} className="btn-luxury w-full">{busy ? "Signing in…" : "Sign in"}</button>
        <Link to="/forgot-password" className="inline-block text-[15px] underline underline-offset-4">Forgot your password?</Link>
      </form>
      {import.meta.env.DEV && (
        <button
          type="button"
          onClick={() => {
            setEmail("ananya@luxora.fashion");
            setPassword("LuxoraClient@2026");
          }}
          className="mt-8 w-full border border-dashed border-sand px-4 py-3 text-left text-sm text-taupe hover:border-obsidian"
        >
          Development only: fill in the demo customer
        </button>
      )}
    </AuthShell>
  );
};

export const RegisterPage: React.FC = () => {
  const { register, user, loading } = useAuth();
  const { showToast } = useToast();
  const [params] = useSearchParams();
  const from = useReturnPath();
  const [form, setForm] = useState({ full_name: "", email: "", password: "", phone: "", referral_code: params.get("ref") ?? "" });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value });
  const { submit, busy, errorBox } = useForm(async () => {
    await register({ ...form, phone: form.phone || undefined, referral_code: form.referral_code || undefined });
    showToast("Welcome to LUXORA. 100 points are in your account.");
  });
  if (!loading && user) return <Navigate to={from} replace />;

  return (
    <AuthShell title="Create an account" image="/images/women-editorial.webp" note={<>Already have one? <Link to="/login" state={{ from }} className="text-obsidian underline underline-offset-4">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-5">
        {errorBox}
        <TextField label="Full name" required minLength={2} autoComplete="name" value={form.full_name} onChange={set("full_name")} />
        <TextField label="Email" type="email" required autoComplete="email" value={form.email} onChange={set("email")} />
        <TextField label="Password" type="password" required minLength={8} autoComplete="new-password" hint="At least 8 characters." value={form.password} onChange={set("password")} />
        <TextField label="Phone (optional)" type="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} />
        <TextField label="Referral code (optional)" value={form.referral_code} onChange={set("referral_code")} />
        <button disabled={busy} className="btn-luxury w-full">{busy ? "Creating your account…" : "Create account"}</button>
        <p className="text-sm text-taupe">
          By creating an account you accept our <Link to="/terms" className="underline">terms</Link> and <Link to="/privacy" className="underline">privacy policy</Link>.
        </p>
      </form>
    </AuthShell>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<{ message: string; dev_reset_token?: string | null } | null>(null);
  const { submit, busy, errorBox } = useForm(async () => setResult(await api.post("/auth/forgot-password", { email })));
  return (
    <AuthShell title="Reset your password" image="/images/lookbook-coat.webp" note={result ? undefined : "We will email you a link to choose a new one."}>
      {result ? (
        <div className="space-y-5">
          <p role="status">{result.message}</p>
          {result.dev_reset_token && (
            <p className="border border-dashed border-sand p-4 text-sm">
              Development only, because email is not set up: <Link to={`/reset-password?token=${result.dev_reset_token}`} className="underline">open the reset link</Link>
            </p>
          )}
          <Link to="/login" className="btn-outline-luxury">Back to sign in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          {errorBox}
          <TextField label="Email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button disabled={busy} className="btn-luxury w-full">Send the link</button>
        </form>
      )}
    </AuthShell>
  );
};

export const ResetPasswordPage: React.FC = () => {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [password, setPassword] = useState("");
  const { submit, busy, errorBox } = useForm(async () => {
    await api.post("/auth/reset-password", { token, new_password: password });
    showToast("Password changed. Sign in with the new one.");
    navigate("/login");
  });
  return (
    <AuthShell title="Choose a new password" image="/images/lookbook-coat.webp">
      {token ? (
        <form onSubmit={submit} className="space-y-5">
          {errorBox}
          <TextField label="New password" type="password" required minLength={8} autoComplete="new-password" hint="At least 8 characters." value={password} onChange={(e) => setPassword(e.target.value)} />
          <button disabled={busy} className="btn-luxury w-full">Save the new password</button>
        </form>
      ) : (
        <p>
          This link is incomplete. <Link to="/forgot-password" className="underline">Ask for a new one</Link>.
        </p>
      )}
    </AuthShell>
  );
};

export const VerifyEmailPage: React.FC = () => {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const { refreshUser, user } = useAuth();
  const [state, setState] = useState<{ done: boolean; message: string }>({ done: false, message: token ? "" : "This link is incomplete." });
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return; // the token works once, so never send it twice
    started.current = true;
    api.post<{ message: string }>("/auth/verify-email", { token }).then(
      (r) => {
        setState({ done: true, message: r.message });
        refreshUser();
      },
      (err) => setState({ done: false, message: errorMessage(err) }),
    );
  }, [token, refreshUser]);

  return (
    <AuthShell title={state.done ? "Email confirmed" : state.message ? "We could not confirm that" : "Confirming your email"} image="/images/women-editorial.webp">
      <p role="status" className="mb-6">{state.message || "One moment…"}</p>
      {state.message && (
        <Link to={state.done ? "/shop" : user ? "/account" : "/login"} className="btn-luxury">
          {state.done ? "Start shopping" : user ? "Send a new link from your account" : "Sign in to get a new link"}
        </Link>
      )}
    </AuthShell>
  );
};
