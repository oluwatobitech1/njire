const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", minimumFractionDigits: 0, maximumFractionDigits: 2 });

export const formatKobo = (kobo: number) => naira.format(kobo / 100);
/** For form fields: 4000000 → "40,000". */
export const koboToInput = (kobo: number) => (kobo / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 });

/** Reads "40,000", "₦40000" or "40000.50". Returns null for anything unclear, rather than guessing. */
export function parseNaira(text: string): number | null {
  const clean = text.trim().replace(/^(₦|NGN|N)\s*/i, "");
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, part = ""] = clean.replaceAll(",", "").split(".");
  const kobo = Number(whole) * 100 + Number(part.padEnd(2, "0"));
  return Number.isSafeInteger(kobo) && kobo <= 100_000_000_000 ? kobo : null;
}

/** Turns 0803 123 4567 or 234 803… into +2348031234567. Other countries need a leading +. */
export function parsePhone(text: string): string | null {
  const clean = text.replace(/[\s().-]/g, "");
  if (/^0[789]\d{9}$/.test(clean)) return `+234${clean.slice(1)}`;
  if (/^234[789]\d{9}$/.test(clean)) return `+${clean}`;
  if (clean.startsWith("+234")) return /^\+234[789]\d{9}$/.test(clean) ? clean : null;
  return /^\+[1-9]\d{7,14}$/.test(clean) ? clean : null;
}

export const formatDate = (date: Date, timeZone: string) =>
  date.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone });

/** "5 minutes ago", for recent events. */
export function timeAgo(date: Date, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - date.getTime()) / 60_000));
  const unit = (n: number, name: string) => `${n} ${name}${n === 1 ? "" : "s"} ago`;
  if (minutes < 1) return "Just now";
  if (minutes < 60) return unit(minutes, "minute");
  if (minutes < 1440) return unit(Math.floor(minutes / 60), "hour");
  return unit(Math.floor(minutes / 1440), "day");
}
