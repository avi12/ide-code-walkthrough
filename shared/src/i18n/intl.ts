const MINUTE = 60_000;
const UNITS: readonly (readonly [Intl.RelativeTimeFormatUnit, number])[] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", MINUTE]
];

/** "2 hours ago", "yesterday", in the locale's own words; a minute at the least. */
export function formatRelativeTime({ time, now, locale }: { time: number; now: number; locale: string }) {
  const elapsed = Math.max(0, now - time);
  const [unit, size] = UNITS.find(([, length]) => elapsed >= length) ?? ["minute", MINUTE];
  return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-Math.floor(elapsed / size), unit);
}

export function formatNumber({ value, locale }: { value: number; locale: string }) {
  return new Intl.NumberFormat(locale).format(value);
}

export function formatDate({ time, locale }: { time: number; locale: string }) {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(time);
}
