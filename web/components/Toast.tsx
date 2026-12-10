"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

export type ToastCloseReason = "timeout" | "action" | "replaced" | "unmount";

export type ToastSpec = {
  message: string;
  action?: { label: string; onAction: () => void };
  /** Milliseconds on screen; undo toasts get longer. */
  duration?: number;
  onClose?: (reason: ToastCloseReason) => void;
};

type Active = ToastSpec & { id: number };

const ToastContext = createContext<(spec: ToastSpec) => void>(() => {});

/** One toast at a time, bottom centre, announced politely. A new toast closes the previous one ("replaced"). */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState<Active | null>(null);
  const activeRef = useRef<Active | null>(null);
  const nextId = useRef(1);

  const close = useCallback((id: number, reason: ToastCloseReason) => {
    const current = activeRef.current;
    if (!current || current.id !== id) return;
    activeRef.current = null;
    setActive(null);
    current.onClose?.(reason);
  }, []);

  const show = useCallback(
    (spec: ToastSpec) => {
      if (activeRef.current) close(activeRef.current.id, "replaced");
      const next = { ...spec, id: nextId.current++ };
      activeRef.current = next;
      setActive(next);
    },
    [close],
  );

  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => close(active.id, "timeout"), active.duration ?? (active.action ? 6000 : 3200));
    return () => window.clearTimeout(timer);
  }, [active, close]);

  // Pending actions (a deferred hide) must still run if the provider goes away.
  useEffect(() => () => {
    const current = activeRef.current;
    activeRef.current = null;
    current?.onClose?.("unmount");
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast-region" role="status" aria-live="polite" aria-atomic="true">
        {active ? (
          <div className="toast" key={active.id}>
            <span>{active.message}</span>
            {active.action ? (
              <button
                type="button"
                onClick={() => {
                  active.action!.onAction();
                  close(active.id, "action");
                }}
              >
                {active.action.label}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
