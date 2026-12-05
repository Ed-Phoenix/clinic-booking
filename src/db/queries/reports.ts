import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { db } from '../client';
import { appointments, services } from '../schema';

/*
 * Aggregates for the reports page. The database does the counting (GROUP BY
 * with FILTER clauses), so only a handful of summary rows travel to the app,
 * however many appointments the period holds.
 *
 * Only appointments that already started count: the future is the agenda's job.
 */

/** `count(*) filter (where status = …)` as a number (Postgres returns bigint as a string). */
const countWhere = (status: string) =>
  sql<number>`count(*) filter (where ${appointments.status} = ${status})`.mapWith(Number);

const statusCounts = {
  completed: countWhere('completed'),
  noShow: countWhere('no_show'),
  cancelled: countWhere('cancelled'),
  /** Past appointments still `pending` or `confirmed`: nobody recorded what happened. */
  unrecorded:
    sql<number>`count(*) filter (where ${appointments.status} in ('pending', 'confirmed'))`.mapWith(
      Number,
    ),
  /** Estimated with each service's current price (appointments do not store one). */
  revenueCents:
    sql<number>`coalesce(sum(${services.priceCents}) filter (where ${appointments.status} = 'completed'), 0)`.mapWith(
      Number,
    ),
};

/**
 * One row per week (Monday, in the clinic's time zone) that has appointments
 * in [from, to). Weeks without any are absent; the page fills them with zeros.
 */
export async function getWeeklyStats(from: Date, to: Date, timeZone: string) {
  // `at time zone` turns the UTC instant into local wall-clock time, so a
  // Sunday-night appointment lands in the right week.
  const week = sql<string>`to_char(date_trunc('week', ${appointments.startsAt} at time zone ${timeZone}), 'YYYY-MM-DD')`;
  return (
    db
      .select({ week, ...statusCounts })
      .from(appointments)
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(and(gte(appointments.startsAt, from), lt(appointments.startsAt, to)))
      // By position: repeating the expression would send the time zone as a second
      // parameter, and Postgres would not see the two as the same expression.
      .groupBy(sql`1`)
      .orderBy(sql`1`)
  );
}

/** Every service with its appointments in [from, to), most requested first. */
export async function getServiceStats(from: Date, to: Date) {
  const requested =
    sql<number>`count(${appointments.id}) filter (where ${appointments.status} <> 'cancelled')`.mapWith(
      Number,
    );
  return (
    db
      .select({ id: services.id, name: services.name, requested, ...statusCounts })
      .from(services)
      // A left join with the period in the ON clause keeps services with no appointments.
      .leftJoin(
        appointments,
        and(
          eq(appointments.serviceId, services.id),
          gte(appointments.startsAt, from),
          lt(appointments.startsAt, to),
        ),
      )
      .groupBy(services.id)
      .orderBy(desc(requested), services.sortOrder)
  );
}
