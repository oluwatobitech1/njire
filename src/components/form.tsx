"use client";

import { createContext, useActionState, useContext, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { buttonClass, dangerButtonClass, inputClass } from "./styles";
import { Modal, useCloseModal } from "./ui/modal";
import { useToast } from "./ui/toast";

export type FormState = { message?: string; errors?: Record<string, string>; values?: Record<string, string> };
type Action = (state: FormState, form: FormData) => Promise<FormState>;

export const Context = createContext<FormState>({});

/** A form that keeps what was typed, shows each problem beside its field, and confirms when it has saved. */
export function Form({ action, children, className = "" }: { action: Action; children: ReactNode; className?: string }) {
  const toast = useToast();
  const close = useCloseModal();
  // Confirmed here, not in an effect, because saving often removes this very form from the page.
  const [state, submit] = useActionState(async (previous: FormState, form: FormData) => {
    const next = await action(previous, form);
    if (next.message) {
      close();
      toast(next.message);
    }
    return next;
  }, {});
  return (
    <Context value={state}>
      <form action={submit} noValidate className={`flex flex-col gap-5 ${className}`}>
        {children}
        <div aria-live="polite" className="empty:hidden">
          {state.errors?.form && <p className="text-danger">{state.errors.form}</p>}
        </div>
      </form>
    </Context>
  );
}

type FieldProps = { label: string; name: string; hint?: string } & ComponentProps<"input">;

export function Field({ label, name, id = name, hint, defaultValue, className = "", ...props }: FieldProps) {
  const { errors, values } = useContext(Context);
  const value = values?.[name] ?? defaultValue;
  const error = errors?.[name];
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[0.9375rem] font-medium">
        {label}
      </label>
      <input
        id={id}
        name={name}
        key={String(value)}
        defaultValue={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-help` : undefined}
        className={inputClass}
        {...props}
      />
      <Help id={`${id}-help`} hint={hint} error={error} />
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
      <label htmlFor={name} className="mb-1.5 block text-[0.9375rem] font-medium">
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
      <label htmlFor={name} className="mb-1.5 block text-[0.9375rem] font-medium">
        {label}
      </label>
      <textarea id={name} name={name} key={value} defaultValue={value} rows={4} className={inputClass} />
      <Help hint={hint} error={errors?.[name]} />
    </div>
  );
}

export function Submit({ children, busy = "Saving…", danger }: { children: ReactNode; busy?: string; danger?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`self-start ${danger ? dangerButtonClass : buttonClass}`}>
      {pending ? busy : children}
    </button>
  );
}

/** Asks before removing something. */
export function RemoveButton({ name, action, children }: { name: string; action: Action; children: ReactNode }) {
  return (
    <Modal
      trigger="Remove"
      label={`Remove ${name}`}
      triggerClass="rounded px-2 py-1 text-muted underline-offset-2 hover:text-danger hover:underline"
      title={`Remove ${name}?`}
    >
      <Form action={action}>
        <p className="text-muted">{children}</p>
        <Submit busy="Removing…" danger>
          Remove
        </Submit>
      </Form>
    </Modal>
  );
}

export function TimeField({ name, label, defaultValue }: { name: string; label: string; defaultValue?: string }) {
  const value = useContext(Context).values?.[name] ?? defaultValue;
  return <input type="time" name={name} key={value} aria-label={label} defaultValue={value} className={inputClass} />;
}
