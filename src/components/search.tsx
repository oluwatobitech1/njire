import Link from "next/link";
import { inputClass, linkClass, quietButtonClass } from "./styles";
import { Icon } from "./ui/icons";

/** A search box that works without JavaScript and keeps the search in the address, so it can be shared. */
export function Search({ label, value, clear }: { label: string; value: string; clear: string }) {
  return (
    <form role="search" className="flex flex-wrap items-center gap-2 px-4 py-3">
      <div className="relative w-full max-w-xs min-w-0 flex-1">
        <Icon name="search" size={18} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
        <input type="search" name="q" aria-label={label} placeholder={label} defaultValue={value} key={value} maxLength={80} className={`${inputClass} pl-9`} />
      </div>
      <button type="submit" className={quietButtonClass}>
        Search
      </button>
      {value && (
        <Link href={clear} className={`${linkClass} px-2`}>
          Clear
        </Link>
      )}
    </form>
  );
}

export const readQuery = (q: string | string[] | undefined) => (typeof q === "string" ? q.trim().slice(0, 80) : "");
