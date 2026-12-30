import React, { useState } from "react";
import { api } from "../../lib/api";
import { useAction } from "../../lib/hooks";
import { useAuth } from "../../context/AuthContext";
import type { Address } from "../../types";
import { Checkbox, TextField } from "../ui/Field";

export const AddressLines: React.FC<{ address: Partial<Address> | Record<string, string> }> = ({ address: a }) => (
  <address className="not-italic leading-relaxed">
    {a.recipient_name}
    <br />
    {a.line1}
    {a.line2 && <>, {a.line2}</>}
    <br />
    {a.city}, {a.state} {a.postal_code}
    {a.phone && (
      <>
        <br />
        {a.phone}
      </>
    )}
  </address>
);

export const AddressForm: React.FC<{ address?: Address; onSaved: (id: string) => void; onCancel?: () => void }> = ({ address, onSaved, onCancel }) => {
  const { user } = useAuth();
  const { busy, run } = useAction();
  const [form, setForm] = useState({
    label: address?.label ?? "Home",
    recipient_name: address?.recipient_name ?? user?.full_name ?? "",
    phone: address?.phone ?? user?.phone ?? "",
    line1: address?.line1 ?? "",
    line2: address?.line2 ?? "",
    city: address?.city ?? "",
    state: address?.state ?? "",
    postal_code: address?.postal_code ?? "",
    country: address?.country ?? "India",
    is_default: address?.is_default ?? false,
  });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (address) {
        await api.put(`/users/addresses/${address.id}`, form);
        onSaved(address.id);
      } else {
        onSaved((await api.post<{ id: string }>("/users/addresses", form)).id);
      }
    }, "Address saved.");
  };

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <TextField label="Full name" required minLength={2} autoComplete="name" value={form.recipient_name} onChange={set("recipient_name")} />
      <TextField label="Phone" type="tel" required minLength={7} autoComplete="tel" value={form.phone} onChange={set("phone")} />
      <TextField className="sm:col-span-2" label="Address" required minLength={3} autoComplete="address-line1" value={form.line1} onChange={set("line1")} />
      <TextField className="sm:col-span-2" label="Flat, floor or landmark (optional)" autoComplete="address-line2" value={form.line2} onChange={set("line2")} />
      <TextField label="City" required minLength={2} autoComplete="address-level2" value={form.city} onChange={set("city")} />
      <TextField label="State" required minLength={2} autoComplete="address-level1" value={form.state} onChange={set("state")} />
      <TextField label="PIN code" required pattern="[1-9][0-9]{5}" title="Six digits" inputMode="numeric" autoComplete="postal-code" value={form.postal_code} onChange={set("postal_code")} />
      <TextField label="Save as" required value={form.label} onChange={set("label")} />
      <div className="sm:col-span-2">
        <Checkbox label="Use as my default address" checked={form.is_default} onChange={(is_default) => setForm({ ...form, is_default })} />
      </div>
      <div className="flex gap-3 sm:col-span-2">
        <button disabled={busy} className="btn-luxury">
          Save address
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn-outline-luxury">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
};
