import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, saveTokens } from "../lib/api";
import { formatCount, formatDate, statusLabel } from "../lib/format";
import { useAction, useApi, useTitle } from "../lib/hooks";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { Address } from "../types";
import type { NotificationList } from "../components/layout/NotificationBell";
import { AddressForm, AddressLines } from "../components/commerce/AddressForm";
import { ErrorState } from "../components/ui/EmptyState";
import { Checkbox, SelectField, TextField } from "../components/ui/Field";
import { Modal } from "../components/ui/Modal";
import { PageHead } from "../components/ui/Section";
import { Skeleton } from "../components/ui/Skeleton";

const TABS: [string, string][] = [
  ["overview", "Overview"],
  ["details", "Your details"],
  ["addresses", "Addresses"],
  ["notifications", "Notifications"],
  ["security", "Password"],
];

export const AccountPage: React.FC = () => {
  useTitle("Your account");
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([key]) => key === params.get("tab")) ? params.get("tab")! : "overview";
  if (!user) return null;
  return (
    <div className="page">
      <PageHead title={`Hello, ${user.full_name.split(" ")[0]}`} />
      <div className="grid gap-10 lg:grid-cols-[14rem_1fr] lg:gap-20">
        <nav aria-label="Account" className="scroll-row -mx-4 flex gap-6 overflow-x-auto border-b border-beige px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-col lg:gap-1 lg:border-0 lg:px-0">
          {TABS.map(([key, label]) => (
            <button key={key} aria-current={tab === key ? "page" : undefined} onClick={() => setParams(key === "overview" ? {} : { tab: key })} className={`shrink-0 border-b py-2.5 text-left lg:border-b-0 lg:border-l lg:pl-4 ${tab === key ? "border-obsidian" : "border-transparent text-taupe hover:text-obsidian lg:border-beige"}`}>
              {label}
            </button>
          ))}
          <button
            onClick={async () => {
              await logout();
              navigate("/");
            }}
            className="shrink-0 py-2.5 text-left text-taupe hover:text-obsidian lg:mt-4 lg:pl-4"
          >
            Sign out
          </button>
        </nav>
        <div className="min-w-0 max-w-3xl">
          {!user.is_verified && <VerifyNotice />}
          {tab === "overview" && <Overview />}
          {tab === "details" && <Details />}
          {tab === "addresses" && <Addresses />}
          {tab === "notifications" && <Notifications />}
          {tab === "security" && <Security />}
        </div>
      </div>
    </div>
  );
};

const VerifyNotice: React.FC = () => {
  const { busy, run } = useAction();
  const [sent, setSent] = useState<{ message: string; dev_verification_token?: string | null } | null>(null);
  return (
    <div className="mb-8 border-l-2 border-gold bg-cream px-5 py-4">
      {sent ? (
        <p role="status">
          {sent.message}
          {sent.dev_verification_token && (
            <Link to={`/verify-email?token=${sent.dev_verification_token}`} className="ml-2 underline">Development only: open it</Link>
          )}
        </p>
      ) : (
        <p>
          Please confirm your email address.{" "}
          <button disabled={busy} onClick={() => run(async () => setSent(await api.post("/auth/resend-verification")))} className="underline underline-offset-4">Send the link again</button>
        </p>
      )}
    </div>
  );
};

const Overview: React.FC = () => {
  const { user } = useAuth();
  const links: [string, string, string][] = [
    ["Orders", "Track, return or download an invoice", "/orders"],
    ["Rewards", `${user!.tier} member with ${formatCount(user!.points_balance)} points`, "/loyalty"],
    ["Wishlist", "Saved pieces and outfits", "/wishlist"],
    ["Style profile", "See your quiz result, or take it again", "/quiz"],
    ["Try-on looks", "Previews made from your photos", "/try-on"],
    ["Saved community looks", "Outfits you bookmarked", "/community?view=saved"],
  ];
  return (
    <ul className="border-t border-beige">
      {links.map(([title, note, to]) => (
        <li key={to} className="border-b border-beige">
          <Link to={to} className="group block py-5">
            <span className="font-serif text-2xl group-hover:text-gold-dark">{title}</span>
            <span className="mt-1 block text-taupe">{note}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
};

type Profile = Record<string, string | string[] | null>;
interface ProfileResponse {
  full_name: string;
  phone: string | null;
  email: string;
  profile: Profile;
}
const FIELDS = ["gender_preference", "preferred_style", "preferred_fit", "height_cm", "weight_kg", "chest_cm", "waist_cm", "hip_cm"];

const Details: React.FC = () => {
  const { refreshUser, logout, user } = useAuth();
  const { data, error, reload } = useApi<ProfileResponse>("/users/profile");
  const [form, setForm] = useState<Record<string, string>>({});
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState("");
  const { busy, run } = useAction();
  const navigate = useNavigate();
  useEffect(() => {
    if (!data) return;
    setForm({
      full_name: data.full_name,
      phone: data.phone ?? "",
      date_of_birth: (data.profile.date_of_birth as string) ?? "",
      ...Object.fromEntries(FIELDS.map((f) => [f, (data.profile[f] as string) ?? ""])),
    });
  }, [data]);
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Skeleton className="h-96" />;

  const bind = (key: string) => ({ value: form[key] ?? "", onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value }) });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const { date_of_birth, ...rest } = form;
      await api.put("/users/profile", date_of_birth && !data.profile.date_of_birth ? form : rest);
      await refreshUser();
      reload();
    }, "Details saved.");
  };
  const measure = (key: string, label: string) => <TextField label={label} type="number" step="0.1" min={0} max={260} inputMode="decimal" {...bind(key)} />;

  return (
    <>
      <form onSubmit={submit} className="space-y-10">
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField label="Full name" required minLength={2} autoComplete="name" {...bind("full_name")} />
          <TextField label="Phone" type="tel" autoComplete="tel" {...bind("phone")} />
          <TextField label="Email" value={data.email} disabled readOnly />
          <TextField label="Date of birth" type="date" max={new Date().toISOString().slice(0, 10)} disabled={!!data.profile.date_of_birth} hint={data.profile.date_of_birth ? "Contact us if this needs correcting." : "For your birthday reward. You can set this once."} {...bind("date_of_birth")} />
        </div>
        <section>
          <h2 className="mb-5 text-2xl">Style and fit</h2>
          <div className="grid gap-5 sm:grid-cols-3">
            <SelectField label="I shop for" {...bind("gender_preference")}>
              <option value="">No preference</option>
              <option value="women">Women</option>
              <option value="men">Men</option>
              <option value="kids">Kids</option>
              <option value="unisex">Unisex</option>
            </SelectField>
            <SelectField label="Fit" {...bind("preferred_fit")}>
              <option value="">No preference</option>
              {["slim", "regular", "relaxed", "oversized"].map((f) => <option key={f} value={f}>{statusLabel(f)}</option>)}
            </SelectField>
            <SelectField label="Style" {...bind("preferred_style")}>
              <option value="">No preference</option>
              {["Minimalist", "Casual", "Streetwear", "Luxury", "Chic", "Vintage", "Feminine", "Formal"].map((s) => <option key={s}>{s}</option>)}
            </SelectField>
          </div>
        </section>
        <section>
          <h2 className="mb-2 text-2xl">Measurements</h2>
          <p className="mb-5 text-taupe">Used only to suggest sizes.</p>
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-5">
            {measure("height_cm", "Height (cm)")}
            {measure("weight_kg", "Weight (kg)")}
            {measure("chest_cm", "Chest (cm)")}
            {measure("waist_cm", "Waist (cm)")}
            {measure("hip_cm", "Hip (cm)")}
          </div>
        </section>
        <button disabled={busy} className="btn-luxury">Save details</button>
      </form>

      {user?.role === "customer" && (
        <section className="mt-16 border-t border-beige pt-10">
          <h2 className="mb-2 text-2xl">Delete your account</h2>
          <p className="mb-5 max-w-xl text-taupe">This removes your profile, addresses, photos, posts and saved looks. Order records stay, without your contact details, because tax law requires them.</p>
          <button onClick={() => setDeleting(true)} className="btn-outline-luxury">Delete my account</button>
          <Modal open={deleting} onClose={() => setDeleting(false)} title="Delete your account?">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  await api.post("/users/delete-account", { password });
                  await logout();
                  navigate("/");
                }, "Your account has been deleted.");
              }}
              className="space-y-5"
            >
              <p>This cannot be undone. Any points you have will be lost.</p>
              <TextField label="Your password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button disabled={busy} className="btn-luxury">Delete for good</button>
            </form>
          </Modal>
        </section>
      )}
    </>
  );
};

const Addresses: React.FC = () => {
  const { data, error, reload } = useApi<Address[]>("/users/addresses");
  const [editing, setEditing] = useState<Address | "new" | null>(null);
  const { busy, run } = useAction();
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Skeleton className="h-64" />;
  return (
    <>
      <ul className="grid gap-5 sm:grid-cols-2">
        {data.map((a) => (
          <li key={a.id} className="border border-sand p-6">
            <h2 className="mb-2 text-xl">
              {a.label}
              {a.is_default && <span className="ml-3 font-sans text-sm text-gold-dark">Default</span>}
            </h2>
            <AddressLines address={a} />
            <div className="mt-4 flex gap-5 text-[15px]">
              <button onClick={() => setEditing(a)} className="underline underline-offset-4">Edit</button>
              <button disabled={busy} onClick={() => run(async () => { await api.del(`/users/addresses/${a.id}`); reload(); }, "Address deleted.")} className="text-taupe underline underline-offset-4">Delete</button>
            </div>
          </li>
        ))}
      </ul>
      {!data.length && <p className="mb-6 text-taupe">Save an address to check out faster.</p>}
      <button onClick={() => setEditing("new")} className="btn-outline-luxury mt-6">Add an address</button>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "New address" : "Edit address"} maxWidth="max-w-2xl">
        {editing && (
          <AddressForm
            address={editing === "new" ? undefined : editing}
            onSaved={() => {
              setEditing(null);
              reload();
            }}
          />
        )}
      </Modal>
    </>
  );
};

const PREFERENCES: [string, string][] = [
  ["order_updates", "Order updates"],
  ["shipping_updates", "Shipping and delivery"],
  ["restock_alerts", "Pieces back in stock"],
  ["promo_emails", "Price drops on my wishlist"],
  ["collection_drops", "New drops"],
  ["loyalty_alerts", "Points and rewards"],
];

const Notifications: React.FC = () => {
  const { data: prefs, setData } = useApi<Record<string, boolean>>("/notifications/preferences");
  const { data: list, reload } = useApi<NotificationList>("/notifications");
  const { run } = useAction();
  const change = (key: string, on: boolean) =>
    run(async () => {
      await api.put("/notifications/preferences", { [key]: on });
      setData((p) => ({ ...p, [key]: on }));
    });
  return (
    <>
      <h2 className="mb-2 text-2xl">What we may tell you about</h2>
      <p className="mb-4 text-taupe">These apply to email and to the list below.</p>
      <div className="mb-14">{prefs && PREFERENCES.map(([key, label]) => <Checkbox key={key} label={label} checked={prefs[key]} onChange={(on) => change(key, on)} />)}</div>
      <div className="mb-4 flex items-end justify-between">
        <h2 className="text-2xl">Recent</h2>
        {!!list?.unread_count && (
          <button onClick={() => run(async () => { await api.post("/notifications/read-all"); reload(); })} className="text-[15px] underline underline-offset-4">Mark all read</button>
        )}
      </div>
      {list?.items.length ? (
        <ul className="border-t border-beige">
          {list.items.map((n) => (
            <li key={n.id} className="border-b border-beige py-4">
              <p className={n.is_read ? "" : "font-medium"}>{n.link ? <Link to={n.link} className="hover:underline">{n.title}</Link> : n.title}</p>
              <p className="text-[15px] text-taupe">{n.message}</p>
              <p className="mt-1 text-sm text-taupe">{formatDate(n.created_at, true)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-taupe">Nothing yet.</p>
      )}
    </>
  );
};

const Security: React.FC = () => {
  const [form, setForm] = useState({ current_password: "", new_password: "" });
  const { busy, run } = useAction();
  const { showToast } = useToast();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const r = await api.post<{ message: string; access_token: string; refresh_token: string }>("/auth/change-password", form);
      saveTokens(r.access_token, r.refresh_token);
      setForm({ current_password: "", new_password: "" });
      showToast(r.message);
    });
  };
  return (
    <form onSubmit={submit} className="max-w-md space-y-5">
      <TextField label="Current password" type="password" required autoComplete="current-password" value={form.current_password} onChange={(e) => setForm({ ...form, current_password: e.target.value })} />
      <TextField label="New password" type="password" required minLength={8} autoComplete="new-password" hint="At least 8 characters. Your other devices will be signed out." value={form.new_password} onChange={(e) => setForm({ ...form, new_password: e.target.value })} />
      <button disabled={busy} className="btn-luxury">Change password</button>
    </form>
  );
};
