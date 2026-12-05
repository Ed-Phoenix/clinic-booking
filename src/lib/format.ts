/*
 * How numbers, prices and dates read on the site (Mexican Spanish).
 * The Intl formatters are created once and reused.
 */

const pesos = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** `50000` (cents) -> `$500`; `35050` -> `$350.50`. */
export function formatPrice(cents: number): string {
  return pesos.format(cents / 100);
}

/** `30` -> `30 min`, `60` -> `1 h`, `90` -> `1 h 30 min`. */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** A database `time` (`09:00:00`) or `HH:MM` value -> `9:00`. */
export function formatClock(time: string): string {
  const [hours = '0', minutes = '00'] = time.split(':');
  return `${Number(hours)}:${minutes}`;
}

/** Index 0 is unused so that ISO weekdays (1 = Monday) index directly. */
export const weekdayNames = [
  '',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
] as const;

const longDate = new Intl.DateTimeFormat('es-MX', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

/**
 * `2026-12-17` -> `jueves 17 de diciembre`. Built from parts because Intl
 * writes `jueves, 17 de diciembre`, and that comma reads oddly mid-sentence
 * ("abre el jueves, 17 de diciembre a las 9:00").
 */
export function formatLongDate(date: string): string {
  // Noon UTC keeps the calendar day the same in every time zone.
  const parts = longDate.formatToParts(new Date(`${date}T12:00:00Z`));
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${part('weekday')} ${part('day')} de ${part('month')}`;
}

/** `jueves 17 de diciembre` -> `Jueves 17 de diciembre`. */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
