import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "./api";
import { useToast } from "../context/ToastContext";

/** Loads a path and keeps the previous data on screen while a new one loads. Pass null to wait. */
export function useApi<T>(path: string | null) {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: path !== null });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (path === null) {
      setState({ data: null, error: null, loading: false });
      return;
    }
    let live = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    api.get<T>(path).then(
      (data) => live && setState({ data, error: null, loading: false }),
      (err) => live && setState((s) => ({ ...s, error: errorMessage(err), loading: false })),
    );
    return () => {
      live = false;
    };
  }, [path, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const setData = useCallback((update: (data: T) => T) => setState((s) => (s.data === null ? s : { ...s, data: update(s.data) })), []);
  return { ...state, reload, setData };
}

/** Wraps a click or submit: one run at a time, and any failure becomes a toast. */
export function useAction() {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (work: () => Promise<unknown>, success?: string): Promise<boolean> => {
      setBusy(true);
      try {
        await work();
        if (success) showToast(success);
        return true;
      } catch (err) {
        showToast(errorMessage(err), "error");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [showToast],
  );
  return { busy, run };
}

export function useTitle(title?: string | null) {
  useEffect(() => {
    document.title = title ? `${title} | LUXORA` : "LUXORA | Premium fashion and personal styling";
  }, [title]);
}
