/** Details that belong to whoever runs the shop. Anything left empty is simply not shown. */
const env = import.meta.env;

export const CONTACT = {
  email: env.VITE_CONTACT_EMAIL || "",
  phone: env.VITE_CONTACT_PHONE || "",
  address: env.VITE_CONTACT_ADDRESS || "",
};

export const SOCIAL = [
  { label: "Instagram", url: env.VITE_INSTAGRAM_URL },
  { label: "Pinterest", url: env.VITE_PINTEREST_URL },
  { label: "YouTube", url: env.VITE_YOUTUBE_URL },
].filter((s): s is { label: string; url: string } => /^https:\/\//.test(s.url || ""));
