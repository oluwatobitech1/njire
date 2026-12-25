"use client";

import { createContext, useActionState, useContext, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { buttonClass, inputClass } from "./styles";

export type FormState = { message?: string; errors?: Record<string, string>; values?: Record<string, string> };
type Action = (state: FormState, form: FormData) => Promise<FormState>;

export const Context = createContext<FormState>({});

/** A form that keeps what was typed and shows each problem beside its field. */
export function Form({ action, children, className = "" }: { action: Action; children: ReactNode; className?: string }) {
  const [state, submit] = useActionState(action, {});
  return (
    <Context value={state}>
      <form action={submit} noValidate className={`space-y-5 ${className}`}>
        {children}
        <div aria-live="polite">
          {state.errors?.form && <p className="text-danger">{state.errors.form}</p>}
          {state.message && <p className="font-medium text-brand">{state.message}</p>}
        </div>
      </form>
    </Context>
  );
}


type FieldProps = { label: string; name: string; hint?: string } & ComponentProps<"input">;

export function Field({ label, name, hint, defaultValue, className = "", ...props }: FieldProps) {
  const { errors, values } = useContext(Context);
  const value = values?.[name] ?? defaultValue;
  const error = errors?.[name];
  return (
    <div className={className}>
      <label htmlFor={name} className="mb-1.5 block font-medium">
        {label}
      </label>
      <input
        id={name}
        name={name}
        key={String(value)}
        defaultValue={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${name}-help` : undefined}
        className={inputClass}
        {...props}
      />
      <Help id={`${name}-help`} hint={hint} error={error} />
    </div>
  );
}

export function Help({ id, hint, error }: { id?: string; hint?: string; error?: string }) {
  if (!error && !hint) return null;
  return (
    <p id={id} className={`mt-1.5 text-sm ${error ? "text-danger" : "text-muted"}`}>
      {error ?? hint}
    </p>
  );
}

export function FieldError({ name }: { name: string }) {
  return <Help error={useContext(Context).errors?.[name]} />;
}

type SelectProps = { label: string; name: string; options: readonly (string | { value: string; label: string })[]; placeholder?: string; defaultValue?: string };

export function Select({ label, name, options, placeholder, defaultValue }: SelectProps) {
  const { errors, values } = useContext(Context);
  const value = values?.[name] ?? defaultValue ?? "";
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block font-medium">
        {label}
      </label>
      <select id={name} name={name} key={value} defaultValue={value} aria-invalid={errors?.[name] ? true : undefined} className={inputClass}>
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((option) => {
          const { value, label } = typeof option === "string" ? { value: option, label: option } : option;
          return (
            <option key={value} value={value}>
              {label}
            </option>
          );
        })}
      </select>
      <FieldError name={name} />
    </div>
  );
}

export function TextArea({ label, name, hint, defaultValue }: { label: string; name: string; hint?: string; defaultValue?: string }) {
  const { errors, values } = useContext(Context);
  const value = values?.[name] ?? defaultValue;
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block font-medium">
        {label}
      </label>
      <textarea id={name} name={name} key={value} defaultValue={value} rows={4} className={inputClass} />
      <Help hint={hint} error={errors?.[name]} />
    </div>
  );
}


export function Submit({ children, busy = "Saving…" }: { children: ReactNode; busy?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass}>
      {pending ? busy : children}
    </button>
  );
}

/** A small button that runs one action, such as removing a row. */
export function ActionButton({ action, label, children }: { action: () => Promise<void>; label: string; children: ReactNode }) {
  return (
    <form action={action}>
      <button type="submit" aria-label={label} className="rounded px-2 py-1 text-sm text-muted underline-offset-2 hover:text-danger hover:underline">
        {children}
      </button>
    </form>
  );
}

export function TimeField({ name, label, defaultValue }: { name: string; label: string; defaultValue?: string }) {
  const value = useContext(Context).values?.[name] ?? defaultValue;
  return <input type="time" name={name} key={value} aria-label={label} defaultValue={value} className={`${inputClass} min-w-0`} />;
}
