/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin of the API, e.g. https://api.example.com. Empty means "same origin". */
  readonly VITE_API_URL?: string;
  readonly VITE_CONTACT_EMAIL?: string;
  readonly VITE_CONTACT_PHONE?: string;
  readonly VITE_CONTACT_ADDRESS?: string;
  readonly VITE_INSTAGRAM_URL?: string;
  readonly VITE_PINTEREST_URL?: string;
  readonly VITE_YOUTUBE_URL?: string;
}

interface Window {
  Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
}
