"use client";

import { createContext, useContext, useId, useRef, type ReactNode } from "react";
import { iconButtonClass } from "../styles";
import { Icon } from "./icons";

const Close = createContext<() => void>(() => {});
/** Lets a form inside a modal close it once saved. */
export const useCloseModal = () => useContext(Close);

/** A button that opens a dialog. The browser handles focus, Escape and the page behind it. */
export function Modal({ trigger, triggerClass, label, title, children }: { trigger: ReactNode; triggerClass: string; label?: string; title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = () => dialog.current?.close();
  return (
    <>
      <button type="button" aria-label={label} className={triggerClass} onClick={() => dialog.current?.showModal()}>
        {trigger}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClick={(event) => event.target === dialog.current && close()}
        className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl bg-surface p-0 text-left text-base font-normal whitespace-normal text-ink shadow-2xl"
      >
        <div className="p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 id={titleId} className="font-display text-xl font-semibold">
              {title}
            </h2>
            <button type="button" aria-label="Close" onClick={close} className={`${iconButtonClass} -mt-1.5 -mr-2`}>
              <Icon name="close" />
            </button>
          </div>
          <Close value={close}>{children}</Close>
        </div>
      </dialog>
    </>
  );
}
