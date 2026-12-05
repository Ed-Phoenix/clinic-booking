/** Facts about the (fictitious) practice that the code depends on. */
export const clinic = {
  /**
   * Every date and time the patient or the staff sees is in this time zone.
   * The database stores instants in UTC (`timestamptz`); this zone is only
   * used to turn them into calendar days and clock times, and back.
   */
  timeZone: 'America/Mexico_City',
} as const;
