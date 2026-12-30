import React from "react";
import { Link } from "react-router-dom";
import { CONTACT, SOCIAL } from "../../lib/site";
import { NewsletterForm } from "./NewsletterForm";

const COLUMNS: { title: string; links: [string, string][] }[] = [
  {
    title: "Shop",
    links: [
      ["New arrivals", "/shop?category=new-arrivals"],
      ["Women", "/shop?gender=women"],
      ["Men", "/shop?gender=men"],
      ["Kids", "/shop?gender=kids"],
      ["Sale", "/shop?on_sale=true"],
      ["Drops", "/drops"],
    ],
  },
  {
    title: "Styling",
    links: [
      ["Ask the stylist", "/stylist"],
      ["Outfit builder", "/outfit-builder"],
      ["Virtual try-on", "/try-on"],
      ["Style quiz", "/quiz"],
      ["Community", "/community"],
    ],
  },
  {
    title: "Help",
    links: [
      ["Your orders", "/orders"],
      ["Shipping and returns", "/shipping-returns"],
      ["Rewards", "/loyalty"],
      ["Contact", "/contact"],
      ["About LUXORA", "/about"],
    ],
  },
];

export const Footer: React.FC = () => (
  <footer className="on-dark mt-24 bg-obsidian pb-24 text-ivory lg:pb-0">
    <div className="page grid gap-12 py-16 lg:grid-cols-[1.4fr_2fr] lg:py-20">
      <div>
        <h2 className="mb-3 text-3xl sm:text-4xl">Letters from LUXORA</h2>
        <p className="mb-6 max-w-md text-ivory/70">New collections, launch dates and members’ offers. Unsubscribe from any email.</p>
        <NewsletterForm />
      </div>
      <div className="grid grid-cols-2 gap-10 sm:grid-cols-3">
        {COLUMNS.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h3 className="mb-4 text-lg">{col.title}</h3>
            <ul className="space-y-1">
              {col.links.map(([label, to]) => (
                <li key={to}>
                  <Link to={to} className="inline-block py-1 text-[15px] text-ivory/70 transition-colors hover:text-ivory">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
    </div>

    {(CONTACT.email || CONTACT.phone || CONTACT.address || SOCIAL.length > 0) && (
      <div className="page flex flex-wrap gap-x-8 gap-y-2 pb-8 text-[15px] text-ivory/70">
        {CONTACT.email && <a href={`mailto:${CONTACT.email}`} className="hover:text-ivory">{CONTACT.email}</a>}
        {CONTACT.phone && <a href={`tel:${CONTACT.phone.replace(/\s/g, "")}`} className="hover:text-ivory">{CONTACT.phone}</a>}
        {CONTACT.address && <span>{CONTACT.address}</span>}
        {SOCIAL.map((s) => (
          <a key={s.label} href={s.url} target="_blank" rel="noreferrer" className="hover:text-ivory">
            {s.label}
          </a>
        ))}
      </div>
    )}

    <div className="border-t border-ivory/15">
      <div className="page flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-6 text-sm text-ivory/60">
        <span>© {new Date().getFullYear()} LUXORA</span>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Link to="/privacy" className="hover:text-ivory">Privacy</Link>
          <Link to="/terms" className="hover:text-ivory">Terms</Link>
          <Link to="/community-guidelines" className="hover:text-ivory">Community guidelines</Link>
          <Link to="/admin" className="hover:text-ivory">Staff</Link>
        </div>
      </div>
    </div>
  </footer>
);
