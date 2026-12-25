"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** A button with a panel beneath it. Closes on Escape, on a click outside, and after a choice. */
export function Dropdown({ button, label, buttonClass, children }: { button: ReactNode; label: string; buttonClass: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => !root.current?.contains(event.target as Node) && setOpen(false);
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      root.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div ref={root} className="relative">
      <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)} className={buttonClass}>
        {button}
      </button>
      {open && (
        <div
          onClick={(event) => (event.target as Element).closest("a,button") && setOpen(false)}
          className="absolute right-0 z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-line bg-surface shadow-xl shadow-forest/10"
        >
          {children}
        </div>
      )}
    </div>
  );
}
