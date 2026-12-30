import React, { useState } from "react";
import { Link, Navigate, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useTitle } from "../../lib/hooks";
import { AnalyticsPage } from "./AnalyticsPage";
import { AuditPage } from "./AuditPage";
import { CataloguePage } from "./CataloguePage";
import { CustomersPage } from "./CustomersPage";
import { MarketingPage } from "./MarketingPage";
import { ModerationPage } from "./ModerationPage";
import { AdminOrdersPage } from "./AdminOrdersPage";
import { OverviewPage } from "./OverviewPage";
import { ProductsPage } from "./ProductsPage";
import { ReturnsPage } from "./ReturnsPage";

const SCREENS: { path: string; label: string; element: React.ReactElement; everyone?: boolean }[] = [
  { path: "overview", label: "Overview", element: <OverviewPage /> },
  { path: "orders", label: "Orders", element: <AdminOrdersPage /> },
  { path: "returns", label: "Returns and refunds", element: <ReturnsPage /> },
  { path: "products", label: "Products and stock", element: <ProductsPage /> },
  { path: "catalogue", label: "Categories and collections", element: <CataloguePage /> },
  { path: "customers", label: "Customers", element: <CustomersPage /> },
  { path: "marketing", label: "Coupons and newsletter", element: <MarketingPage /> },
  { path: "analytics", label: "Analytics", element: <AnalyticsPage /> },
  { path: "moderation", label: "Moderation", element: <ModerationPage />, everyone: true },
  { path: "audit", label: "Audit log", element: <AuditPage /> },
];

export const AdminApp: React.FC = () => {
  useTitle("Admin");
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const screens = SCREENS.filter((s) => s.everyone || user?.role !== "moderator");

  return (
    <div className="min-h-screen bg-white lg:grid lg:grid-cols-[15.5rem_1fr]">
      <aside className="on-dark bg-obsidian text-ivory lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 lg:py-7">
          <Link to="/admin" className="font-serif text-2xl">LUXORA</Link>
          <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Admin menu" className="p-2 lg:hidden">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        <div className={`${open ? "" : "max-lg:hidden"} flex flex-1 flex-col pb-5`}>
          <nav aria-label="Admin" className="flex-1">
            {screens.map((s) => (
              <NavLink key={s.path} to={`/admin/${s.path}`} onClick={() => setOpen(false)} className={({ isActive }) => `block border-l-2 px-5 py-2.5 text-[15px] ${isActive ? "border-gold bg-white/10" : "border-transparent text-ivory/70 hover:text-ivory"}`}>
                {s.label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-6 space-y-2 px-5 text-sm text-ivory/70">
            <p className="truncate">{user?.full_name}, {user?.role === "superadmin" ? "super administrator" : user?.role}</p>
            <p className="flex gap-5">
              <Link to="/" className="underline underline-offset-4 hover:text-ivory">Open the shop</Link>
              <button
                onClick={async () => {
                  await logout();
                  navigate("/admin/login");
                }}
                className="underline underline-offset-4 hover:text-ivory"
              >
                Sign out
              </button>
            </p>
          </div>
        </div>
      </aside>
      <main className="min-w-0 px-4 py-8 sm:px-8 lg:px-10">
        <Routes>
          {screens.map((s) => <Route key={s.path} path={s.path} element={s.element} />)}
          <Route path="*" element={<Navigate to={`/admin/${screens[0].path}`} replace />} />
        </Routes>
      </main>
    </div>
  );
};
