import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Bell } from "lucide-react";
import { api } from "../../lib/api";
import { formatDate } from "../../lib/format";
import { useAuth } from "../../context/AuthContext";

export interface NotificationItem {
  id: string;
  category: string;
  title: string;
  message: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export interface NotificationList {
  unread_count: number;
  items: NotificationItem[];
}

export const NotificationBell: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<NotificationList | null>(null);
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const userId = user?.id;

  const load = useCallback(() => {
    if (userId) api.get<NotificationList>("/notifications").then(setData, () => undefined);
  }, [userId]);

  useEffect(() => {
    setOpen(false);
    load();
  }, [load, pathname]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!user) return null;
  const unread = data?.unread_count ?? 0;

  const openItem = async (n: NotificationItem) => {
    setOpen(false);
    if (n.link) navigate(n.link);
    if (!n.is_read) {
      await api.post(`/notifications/${n.id}/read`).catch(() => undefined);
      load();
    }
  };

  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} className="relative p-2.5 hover:text-gold-dark">
        <Bell className="h-5 w-5" strokeWidth={1.4} />
        {unread > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-gold-dark" />}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-24 z-50 border border-beige bg-ivory shadow-atelier sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:w-96">
          <div className="flex items-center justify-between border-b border-beige px-5 py-3.5">
            <h2 className="text-xl">Notifications</h2>
            {unread > 0 && (
              <button onClick={() => api.post("/notifications/read-all").then(load, () => undefined)} className="text-[13px] underline underline-offset-4">
                Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-[60vh] overflow-y-auto">
            {data?.items.length ? (
              data.items.slice(0, 12).map((n) => (
                <li key={n.id} className="border-b border-beige/60 last:border-0">
                  <button onClick={() => openItem(n)} className="flex w-full gap-3 px-5 py-3.5 text-left hover:bg-cream">
                    <span className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${n.is_read ? "" : "bg-gold-dark"}`} />
                    <span>
                      <span className="block text-[15px] font-medium">{n.title}</span>
                      <span className="block text-sm text-taupe">{n.message}</span>
                      <span className="mt-1 block text-xs text-taupe">{formatDate(n.created_at, true)}</span>
                    </span>
                  </button>
                </li>
              ))
            ) : (
              <li className="px-5 py-10 text-center text-taupe">Order updates, launches and offers will appear here.</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
};
