/**
 * Facts about the practice that the code depends on. The practice is
 * fictitious: no real clinic uses this name, and the address is made up.
 * No doctor is named on purpose, so the demo cannot be mistaken for a real
 * person's practice.
 */
export const clinic = {
  name: 'Consultorio Pulso Claro',
  specialty: 'Medicina general',
  city: 'San Luis Potosí, S.L.P.',
  address: 'Calle del Pulso 120, Centro',

  /**
   * Every date and time the patient or the staff sees is in this time zone.
   * The database stores instants in UTC (`timestamptz`); this zone is only
   * used to turn them into calendar days and clock times, and back.
   */
  timeZone: 'America/Mexico_City',
} as const;

/** Who built the demo: business owners who like it can get in touch. */
export const author = {
  name: 'Eduardo Benítez',
  contactUrl: 'https://eduardo-benitez.vercel.app/#contact',
} as const;
