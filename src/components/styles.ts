const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const button = `inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-2 text-[0.9375rem] font-medium whitespace-nowrap disabled:opacity-60 ${focus}`;

export const buttonClass = `${button} bg-brand text-white hover:bg-brand-dark`;
export const quietButtonClass = `${button} border border-line bg-surface hover:border-muted`;
export const dangerButtonClass = `${button} bg-danger text-white hover:bg-[#8f1d17]`;
export const iconButtonClass = `inline-grid size-9 place-items-center rounded-md text-muted hover:bg-canvas hover:text-ink ${focus}`;
export const inputClass =
  "w-full min-w-0 rounded-md border border-line bg-surface px-3 py-2 placeholder:text-muted/70 hover:border-muted aria-invalid:border-danger focus:border-brand focus:outline-2 focus:outline-brand/25";
export const linkClass = `text-brand underline underline-offset-2 hover:text-brand-dark ${focus}`;
