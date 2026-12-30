import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Heart, Menu, Search, ShoppingBag, User, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../context/CartContext";
import { useWishlist } from "../../context/WishlistContext";
import { formatINR } from "../../lib/format";
import { useApi } from "../../lib/hooks";
import type { Offers } from "../../types";
import { useDialog } from "../ui/Modal";
import { NotificationBell } from "./NotificationBell";

const SHOP_LINKS: [string, string][] = [
  ["New", "/shop?category=new-arrivals"],
  ["Women", "/shop?gender=women"],
  ["Men", "/shop?gender=men"],
  ["Kids", "/shop?gender=kids"],
  ["Drops", "/drops"],
];
const STYLE_LINKS: [string, string, string][] = [
  ["Ask the stylist", "/stylist", "Outfits for an occasion or a budget"],
  ["Outfit builder", "/outfit-builder", "Put pieces together and save the look"],
  ["Virtual try-on", "/try-on", "See a piece on your own photo"],
  ["Style quiz", "/quiz", "Six questions that shape what we show you"],
];
const SEARCHES = ["Silk", "Blazer", "Linen", "Trousers", "Bag"];

export const Navbar: React.FC = () => {
  const { user, isAdmin } = useAuth();
  const { cart } = useCart();
  const { items: wishlist } = useWishlist();
  const { data: offers } = useApi<Offers>("/catalog/offers");
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [styleOpen, setStyleOpen] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const location = useLocation();
  const searchRef = useDialog(searchOpen, () => setSearchOpen(false));
  const menuRef = useDialog(menuOpen, () => setMenuOpen(false));
  const styleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSearchOpen(false);
    setMenuOpen(false);
    setStyleOpen(false);
  }, [location.pathname, location.search]);

  const search = (term: string) => {
    if (!term.trim()) return;
    setSearchOpen(false);
    setQuery("");
    navigate(`/shop?q=${encodeURIComponent(term.trim())}`);
  };

  const badge = "absolute right-0.5 top-0.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-obsidian px-1 text-[10px] font-medium text-ivory";

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:bg-obsidian focus:px-4 focus:py-3 focus:text-ivory">
        Skip to content
      </a>
      {offers && (
        <p className="bg-obsidian px-4 py-2 text-center text-[13px] text-ivory">
          Free standard delivery over {formatINR(offers.free_shipping_threshold)}
          {offers.coupon && (
            <>
              <span className="max-sm:hidden">
                . {offers.coupon.percent}% off orders over {formatINR(offers.coupon.min_order)} with code <strong className="font-medium text-gold-soft">{offers.coupon.code}</strong>
              </span>
            </>
          )}
        </p>
      )}
      <header className="sticky top-0 z-50 border-b border-beige bg-ivory">
        <div className="page grid h-16 grid-cols-[1fr_auto_1fr] items-center gap-4 lg:h-[4.75rem]">
          <div className="flex items-center">
            <button className="-ml-2.5 p-2.5 lg:hidden" onClick={() => setMenuOpen(true)} aria-label="Open menu">
              <Menu className="h-5 w-5" strokeWidth={1.4} />
            </button>
            <nav aria-label="Shop" className="hidden items-center gap-6 text-[15px] lg:flex xl:gap-7">
              {SHOP_LINKS.map(([label, to]) => (
                <Link key={to} to={to} className="hover:text-gold-dark">
                  {label}
                </Link>
              ))}
              <div
                ref={styleRef}
                className="relative"
                onMouseEnter={() => setStyleOpen(true)}
                onMouseLeave={() => setStyleOpen(false)}
                onKeyDown={(e) => e.key === "Escape" && setStyleOpen(false)}
                onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setStyleOpen(false)}
              >
                <button aria-expanded={styleOpen} onClick={() => setStyleOpen(true)} className="flex items-center gap-1 py-4 hover:text-gold-dark">
                  Styling <ChevronDown className={`h-3.5 w-3.5 transition-transform ${styleOpen ? "rotate-180" : ""}`} strokeWidth={1.5} />
                </button>
                {styleOpen && (
                  <div className="absolute -left-6 top-full w-80 border border-beige bg-ivory py-2 shadow-atelier">
                    {STYLE_LINKS.map(([label, to, note]) => (
                      <Link key={to} to={to} className="block px-6 py-3 hover:bg-cream">
                        {label}
                        <span className="block text-sm text-taupe">{note}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
              <Link to="/community" className="hover:text-gold-dark">
                Community
              </Link>
            </nav>
          </div>

          <Link to="/" className="font-serif text-[1.7rem] leading-none tracking-[0.06em] sm:text-3xl" aria-label="LUXORA home">
            LUXORA
          </Link>

          <div className="-mr-2.5 flex items-center justify-end">
            {isAdmin && (
              <Link to="/admin" className="mr-2 hidden text-[15px] hover:text-gold-dark lg:block">
                Admin
              </Link>
            )}
            <button onClick={() => setSearchOpen(true)} className="p-2.5 hover:text-gold-dark" aria-label="Search">
              <Search className="h-5 w-5" strokeWidth={1.4} />
            </button>
            <NotificationBell />
            <Link to="/wishlist" className="relative hidden p-2.5 hover:text-gold-dark lg:block" aria-label={`Wishlist, ${wishlist.length} saved`}>
              <Heart className="h-5 w-5" strokeWidth={1.4} />
              {wishlist.length > 0 && <span className={badge}>{wishlist.length}</span>}
            </Link>
            <Link to={user ? "/account" : "/login"} className="hidden p-2.5 hover:text-gold-dark lg:block" aria-label={user ? "Your account" : "Sign in"}>
              <User className="h-5 w-5" strokeWidth={1.4} />
            </Link>
            <Link to="/cart" className="relative hidden p-2.5 hover:text-gold-dark lg:block" aria-label={`Bag, ${cart.item_count} pieces`}>
              <ShoppingBag className="h-5 w-5" strokeWidth={1.4} />
              {cart.item_count > 0 && <span className={badge}>{cart.item_count}</span>}
            </Link>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {searchOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[70] bg-obsidian/60"
            onMouseDown={(e) => e.target === e.currentTarget && setSearchOpen(false)}
          >
            <motion.div ref={searchRef} role="dialog" aria-modal="true" aria-label="Search" tabIndex={-1} initial={{ y: -24 }} animate={{ y: 0 }} exit={{ y: -24 }} className="bg-ivory focus:outline-none">
              <form
                role="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  search(query);
                }}
                className="page py-8 sm:py-12"
              >
                <div className="flex items-center gap-4 border-b border-obsidian">
                  <input
                    data-autofocus
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="What are you looking for?"
                    aria-label="Search the shop"
                    className="min-w-0 flex-1 bg-transparent py-3 font-serif text-2xl placeholder:text-taupe/60 focus:outline-none sm:text-4xl [&::-webkit-search-cancel-button]:hidden"
                  />
                  <button aria-label="Search" className="p-2.5">
                    <Search className="h-5 w-5" strokeWidth={1.4} />
                  </button>
                  <button type="button" onClick={() => setSearchOpen(false)} aria-label="Close search" className="p-2.5">
                    <X className="h-5 w-5" strokeWidth={1.4} />
                  </button>
                </div>
                <div className="mt-6 flex flex-wrap gap-2">
                  {SEARCHES.map((term) => (
                    <button key={term} type="button" onClick={() => search(term)} className="chip">
                      {term}
                    </button>
                  ))}
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[75] bg-obsidian/60 lg:hidden"
            onMouseDown={(e) => e.target === e.currentTarget && setMenuOpen(false)}
          >
            <motion.div
              ref={menuRef}
              role="dialog"
              aria-modal="true"
              aria-label="Menu"
              tabIndex={-1}
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="flex h-full w-[22rem] max-w-[88vw] flex-col overflow-y-auto bg-ivory px-6 pb-8 focus:outline-none"
            >
              <button onClick={() => setMenuOpen(false)} aria-label="Close menu" className="-ml-2.5 my-3 self-start p-2.5">
                <X className="h-5 w-5" strokeWidth={1.4} />
              </button>
              <nav aria-label="Menu" className="flex flex-1 flex-col">
                {[...SHOP_LINKS, ["Sale", "/shop?on_sale=true"]].map(([label, to]) => (
                  <Link key={to} to={to} className="py-2 font-serif text-3xl">
                    {label}
                  </Link>
                ))}
                <div className="my-6 border-t border-beige" />
                {[...STYLE_LINKS.map(([label, to]) => [label, to]), ["Community", "/community"], ["Rewards", "/loyalty"], ...(isAdmin ? [["Admin", "/admin"]] : [])].map(([label, to]) => (
                  <Link key={to} to={to} className="py-2.5 text-lg">
                    {label}
                  </Link>
                ))}
              </nav>
              <Link to={user ? "/account" : "/login"} className="btn-luxury mt-8">
                {user ? "Your account" : "Sign in or create an account"}
              </Link>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
