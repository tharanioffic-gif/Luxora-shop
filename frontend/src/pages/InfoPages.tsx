import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { formatINR } from "../lib/format";
import { useAction, useApi, useTitle } from "../lib/hooks";
import { CONTACT, SOCIAL } from "../lib/site";
import { PageHead } from "../components/ui/Section";

const Article: React.FC<{ title: string; intro?: string; children: React.ReactNode }> = ({ title, intro, children }) => {
  useTitle(title);
  return (
    <div className="page max-w-3xl">
      <PageHead title={title}>{intro}</PageHead>
      <div className="space-y-4 text-[17px] leading-relaxed text-charcoal [&_a]:underline [&_a]:underline-offset-4 [&_h2]:pt-7 [&_h2]:text-2xl [&_h2]:text-obsidian [&_li]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-5">{children}</div>
    </div>
  );
};

export const AboutPage: React.FC = () => {
  useTitle("About");
  return (
    <div className="page">
      <PageHead title="Fewer pieces, worn more often" />
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <img src="/images/women-editorial.webp" alt="A model in ivory tailoring" className="aspect-[4/5] w-full object-cover" />
        <div className="space-y-5 self-end text-lg leading-relaxed text-charcoal">
          <p>LUXORA is built on a small palette: black, ivory, warm beige and gold. Keeping to it means that everything we make goes with everything else we make.</p>
          <p>The same thinking shapes the shop. The stylist only suggests pieces that are in stock. Size advice shows its working, and tells you when it is unsure. The outfit builder prices the whole look before you commit to any of it.</p>
          <p>We think that is what good service looks like: clear answers, and clothes you keep.</p>
          <div className="flex flex-wrap gap-3 pt-3">
            <Link to="/shop" className="btn-luxury">Shop the collection</Link>
            <Link to="/stylist" className="btn-outline-luxury">Ask the stylist</Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const has = CONTACT.email || CONTACT.phone || CONTACT.address;
  return (
    <Article title="Contact" intro="For anything about an order, have your order number ready. It starts with LUX.">
      {CONTACT.email && <p>Email: <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a></p>}
      {CONTACT.phone && <p>Phone: <a href={`tel:${CONTACT.phone.replace(/\s/g, "")}`}>{CONTACT.phone}</a></p>}
      {CONTACT.address && <p>Post: {CONTACT.address}</p>}
      {SOCIAL.length > 0 && (
        <p>
          Follow us on{" "}
          {SOCIAL.map((s, i) => (
            <React.Fragment key={s.label}>
              {i > 0 && ", "}
              <a href={s.url} target="_blank" rel="noreferrer">{s.label}</a>
            </React.Fragment>
          ))}
          .
        </p>
      )}
      {!has && import.meta.env.DEV && (
        <p className="border border-sand bg-cream p-5 text-base">
          Setup note, shown only in development: add VITE_CONTACT_EMAIL, VITE_CONTACT_PHONE and VITE_CONTACT_ADDRESS to frontend/.env to show your contact details here and in the footer.
        </p>
      )}
      <h2>Quicker than writing to us</h2>
      <ul>
        <li><Link to="/orders">Track, cancel or return an order</Link></li>
        <li><Link to="/shipping-returns">Delivery times, costs and returns</Link></li>
        <li><Link to="/account?tab=details">Change your details or delete your account</Link></li>
      </ul>
    </Article>
  );
};

interface StoreConfig {
  free_shipping_threshold: number;
  standard_shipping_fee: number;
  express_shipping_fee: number;
  cod_enabled: boolean;
  return_window_days: number;
}

export const ShippingReturnsPage: React.FC = () => {
  const { data: c } = useApi<StoreConfig>("/orders/config");
  return (
    <Article title="Shipping and returns">
      {c && (
        <>
          <h2>Delivery</h2>
          <ul>
            <li>Standard delivery costs {formatINR(c.standard_shipping_fee)}, and is free on orders over {formatINR(c.free_shipping_threshold)}.</li>
            <li>Express delivery costs {formatINR(c.express_shipping_fee)}, and is free for Gold and Platinum members.</li>
            {c.cod_enabled && <li>You can pay cash on delivery.</li>}
          </ul>
          <p>You will get an update when your order ships and again when it is out for delivery. The tracking number appears on <Link to="/orders">your order</Link>.</p>
          <h2>Cancelling</h2>
          <p>You can cancel an order yourself until it has been packed. If you paid online, the refund starts straight away.</p>
          <h2>Returns and exchanges</h2>
          <p>Ask for a return or an exchange from <Link to="/orders">your orders</Link> within {c.return_window_days} days of delivery. Pieces should be unworn, with their tags attached.</p>
          <ul>
            <li>A return covers the whole order. The refund goes back to the way you paid; cash orders are refunded by bank transfer.</li>
            <li>An exchange swaps one piece for another size or colour of the same piece, while we have it in stock.</li>
          </ul>
        </>
      )}
    </Article>
  );
};

export const PrivacyPage: React.FC = () => (
  <Article title="Privacy" intro="What we keep, why we keep it, and how to have it removed.">
    <h2>What we hold</h2>
    <ul>
      <li>Your account: name, email address, phone number if you give one, and saved addresses.</li>
      <li>Your orders, payments status and refunds. Card and UPI details go straight to Razorpay and never reach our servers.</li>
      <li>Your style profile: quiz answers, measurements and date of birth, if you choose to add them.</li>
      <li>What you publish: reviews, photos, posts and comments.</li>
    </ul>
    <h2>The stylist</h2>
    <p>What you type to the stylist may be sent to the AI service we use to write the answer, with your style preferences. Your name, email address and orders are not sent. When you are signed in we keep your questions so you can look back at them.</p>
    <h2>Virtual try-on photos</h2>
    <p>A photo you upload is sent to our try-on provider to make the preview. We store it privately, so only you can open it from your account. Delete it whenever you like on the <Link to="/try-on">try-on page</Link>, and our copy is removed at once.</p>
    <h2>Emails</h2>
    <p>We send updates about your orders. Everything else is optional: choose what you receive in <Link to="/account?tab=notifications">notification settings</Link>, or use the unsubscribe link in any newsletter.</p>
    <h2>Deleting your data</h2>
    <p>You can delete your account from <Link to="/account?tab=details">your details</Link>. That removes your profile, addresses, photos, posts and saved looks. We keep order records without your contact details, because tax law requires it.</p>
    <h2>In your browser</h2>
    <p>We store a sign-in token in your browser so you stay signed in. We do not use advertising trackers.</p>
  </Article>
);

export const TermsPage: React.FC = () => (
  <Article title="Terms of sale">
    <h2>Orders and prices</h2>
    <p>Prices are in Indian rupees. GST is added at checkout and shown before you pay. An order is accepted when we confirm it. If a piece turns out to be unavailable we cancel the order and refund you in full.</p>
    <h2>Payment</h2>
    <p>Online payments are handled by Razorpay. An order that is waiting for payment holds its pieces for a short time, after which it is released.</p>
    <h2>Limited editions and early access</h2>
    <p>Launch times are shown on each drop. Early access is a benefit of membership level and does not guarantee that a piece will still be available.</p>
    <h2>Points</h2>
    <p>Points are earned on delivered orders and can be spent at checkout. They have no cash value, and are taken back if the order is returned.</p>
    <h2>Styling and size advice</h2>
    <p>Suggestions, size recommendations and try-on previews are guidance. They cannot promise how a piece will fit or look on you.</p>
    <h2>Returns</h2>
    <p>See <Link to="/shipping-returns">shipping and returns</Link>. Your rights under consumer law are not affected.</p>
  </Article>
);

export const GuidelinesPage: React.FC = () => (
  <Article title="Community guidelines" intro="The community is for sharing how you wear things. Keep it kind and keep it yours.">
    <ul>
      <li>Post your own photos, or photos you have permission to share. Ask the people in them first.</li>
      <li>Talk about clothes, not bodies. Comments about someone’s weight, skin, age or background are removed.</li>
      <li>No nudity, hate, harassment or threats.</li>
      <li>No advertising, resale listings or links to other shops.</li>
      <li>Do not post anyone’s private details, including your own address or phone number.</li>
    </ul>
    <h2>Reporting</h2>
    <p>Use the report option on any post. A moderator reviews each report, and the person who posted does not see who sent it.</p>
    <h2>What happens next</h2>
    <p>Posts that break these rules are taken down and the author is told. Repeated or serious cases lead to the account being closed.</p>
  </Article>
);

export const UnsubscribePage: React.FC = () => {
  const [params] = useSearchParams();
  const token = params.get("token");
  const [message, setMessage] = useState("");
  const { busy, run } = useAction();
  return (
    <Article title="Unsubscribe">
      {message ? (
        <p role="status">{message}</p>
      ) : token ? (
        <>
          <p>Stop receiving the LUXORA newsletter? Emails about your orders will still arrive.</p>
          <button disabled={busy} onClick={() => run(async () => setMessage((await api.post<{ message: string }>(`/newsletter/unsubscribe?token=${encodeURIComponent(token)}`)).message))} className="btn-luxury">
            Unsubscribe
          </button>
        </>
      ) : (
        <p>Open this page from the unsubscribe link at the bottom of one of our emails.</p>
      )}
    </Article>
  );
};

export const NotFoundPage: React.FC = () => {
  useTitle("Page not found");
  return (
    <div className="page flex min-h-[60vh] flex-col items-center justify-center text-center">
      <h1 className="text-5xl sm:text-7xl">Nothing hanging here</h1>
      <p className="mb-8 mt-4 max-w-md text-taupe">The page you wanted has moved or never existed.</p>
      <Link to="/shop" className="btn-luxury">Go to the shop</Link>
    </div>
  );
};
