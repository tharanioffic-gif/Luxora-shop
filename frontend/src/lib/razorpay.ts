import { api } from "./api";
import type { UserSummary } from "../types";

export interface RazorpayDetails {
  key_id: string;
  order_id: string;
  amount: number;
  currency: string;
}

function loadScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("The payment window could not be loaded. Your order is saved, so you can pay from your orders page."));
    document.body.appendChild(script);
  });
}

/**
 * Opens Razorpay and passes what it returns to our server for verification. Resolves when the window closes.
 * The result page always reads the order back from the server, so nothing here decides whether it was paid.
 */
export async function payWithRazorpay(orderId: string, orderNumber: string, details: RazorpayDetails, user: UserSummary | null): Promise<void> {
  await loadScript();
  await new Promise<void>((resolve) => {
    const checkout = new window.Razorpay!({
      key: details.key_id,
      order_id: details.order_id,
      amount: details.amount,
      currency: details.currency,
      name: "LUXORA",
      description: `Order ${orderNumber}`,
      prefill: { name: user?.full_name, email: user?.email, contact: user?.phone || "" },
      theme: { color: "#0E0E0E" },
      handler: async (response: Record<string, string>) => {
        try {
          await api.post("/payments/razorpay/verify", { order_id: orderId, ...response });
        } catch {
          /* The webhook confirms the payment independently. */
        }
        resolve();
      },
      modal: { ondismiss: () => resolve() },
    });
    checkout.open();
  });
}
