"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

type Toast = { id: number; text: string; bad?: boolean };
const Context = createContext<(text: string, bad?: boolean) => void>(() => {});
/** Shows a short message that confirms what just happened. */
export const useToast = () => useContext(Context);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);
  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);
  const show = useCallback(
    (text: string, bad?: boolean) => {
      const id = next.current++;
      setToasts((list) => [...list.slice(-2), { id, text, bad }]);
      setTimeout(() => dismiss(id), 5000);
    },
    [dismiss],
  );
  return (
    <Context value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2 sm:left-auto sm:items-end">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg bg-forest px-4 py-3 text-white shadow-lg shadow-forest/25"
          >
            <Icon name={toast.bad ? "close" : "check"} className="mt-0.5 shrink-0" />
            <p className="flex-1">{toast.text}</p>
            <button type="button" aria-label="Dismiss" onClick={() => dismiss(toast.id)} className="rounded text-forest-text hover:text-white">
              <Icon name="close" size={18} />
            </button>
          </div>
        ))}
      </div>
    </Context>
  );
}
