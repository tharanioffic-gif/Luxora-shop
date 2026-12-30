import React from "react";
import { NavLink } from "react-router-dom";
import { Heart, Home, LayoutGrid, ShoppingBag, User } from "lucide-react";
import { useCart } from "../../context/CartContext";

export const MobileBottomNav: React.FC = () => {
  const { cart } = useCart();
  const items = [
    { to: "/", label: "Home", icon: Home },
    { to: "/shop", label: "Shop", icon: LayoutGrid },
    { to: "/wishlist", label: "Wishlist", icon: Heart },
    { to: "/cart", label: "Bag", icon: ShoppingBag, badge: cart.item_count },
    { to: "/account", label: "Account", icon: User },
  ];

  return (
    <nav aria-label="Main sections" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-beige bg-ivory pb-[env(safe-area-inset-bottom)] lg:hidden">
      {items.map(({ to, label, icon: Icon, badge }) => (
        <NavLink
          key={to}
          to={to}
          end={to === "/"}
          className={({ isActive }) =>
            `relative flex min-h-[3.75rem] flex-col items-center justify-center gap-1 text-[11px] ${isActive ? "text-obsidian before:absolute before:inset-x-4 before:-top-px before:h-0.5 before:bg-obsidian" : "text-taupe"}`
          }
        >
          <span className="relative">
            <Icon className="h-5 w-5" strokeWidth={1.4} />
            {!!badge && (
              <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-obsidian px-1 text-[10px] text-ivory">{badge}</span>
            )}
          </span>
          {label}
        </NavLink>
      ))}
    </nav>
  );
};
