"use client";

import { useActionState } from "react";
import type { RowError } from "@/services/catalogue";
import { buttonClass } from "./styles";

export type ImportState = { message?: string; errors?: RowError[] };

export function ImportForm({ action }: { action: (state: ImportState, form: FormData) => Promise<ImportState> }) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit} className="space-y-5">
      <div>
        <label htmlFor="file" className="mb-1.5 block font-medium">
          CSV file
        </label>
        <input id="file" name="file" type="file" accept=".csv,text/csv" className="w-full rounded-lg border border-line bg-white p-3" />
      </div>
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Checking…" : "Upload products"}
      </button>
      <div aria-live="polite">
        {state.message && <p className="rounded-md bg-brand-soft px-3 py-2 font-medium text-brand-dark">{state.message}</p>}
        {state.errors && (
          <>
            <p className="font-medium text-danger">Nothing was uploaded. Fix these rows, then upload the file again.</p>
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {state.errors.slice(0, 100).map((error, index) => (
                <li key={index} className="flex gap-4 py-2">
                  <span className="w-16 shrink-0 text-muted">Row {error.row}</span>
                  <span>{error.message}</span>
                </li>
              ))}
            </ul>
            {state.errors.length > 100 && <p className="mt-2 text-muted">And {state.errors.length - 100} more.</p>}
          </>
        )}
      </div>
    </form>
  );
}
