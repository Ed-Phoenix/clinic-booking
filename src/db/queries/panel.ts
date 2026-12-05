import { and, asc, count, desc, eq, gt, gte, ilike, inArray, lt, ne, or, sql } from 'drizzle-orm';
import { isAfterStartOnly, statusesThatCanBecome } from '../../lib/appointment-status';
import { cancellationEmail, rescheduleEmail } from '../../lib/emails';
import { db } from '../client';
import {
  appointments,
  businessHours,
  patients,
  services,
  timeOff,
  type AppointmentStatus,
} from '../schema';
import { activeStatuses } from './booking';
import { getEmailData, recordEmail } from './outbox';

/* Queries for the staff panel. Every function here assumes a logged-in user. */

const appointmentColumns = {
  id: appointments.id,
  startsAt: appointments.startsAt,
  endsAt: appointments.endsAt,
  status: appointments.status,
  serviceId: appointments.serviceId,
  serviceName: services.name,
  patientId: patients.id,
  patientName: patients.fullName,
  patientEmail: patients.email,
  patientPhone: patients.phone,
};

/** Every appointment that starts in [from, to), cancelled ones included, in time order. */
export async function getAppointmentsBetween(from: Date, to: Date) {
  return db
    .select(appointmentColumns)
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .where(and(gte(appointments.startsAt, from), lt(appointments.startsAt, to)))
    .orderBy(asc(appointments.startsAt));
}

export async function getAppointment(id: number) {
  const [row] = await db
    .select({ ...appointmentColumns, durationMinutes: services.durationMinutes })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .where(eq(appointments.id, id));
  return row;
}

/**
 * Moves an appointment to a new status if the lifecycle allows it. The
 * allowed "from" statuses and the time rule are part of the UPDATE, so a
 * stale page or two staff members clicking at once cannot break the rules.
 */
export async function setAppointmentStatus(
  id: number,
  next: AppointmentStatus,
  now: Date,
): Promise<boolean> {
  const timeRule = isAfterStartOnly(next)
    ? lt(appointments.startsAt, now)
    : gt(appointments.startsAt, now);
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(appointments)
      .set({ status: next })
      .where(
        and(
          eq(appointments.id, id),
          inArray(appointments.status, statusesThatCanBecome(next)),
          timeRule,
        ),
      )
      .returning({ id: appointments.id });
    if (!updated) return false;

    // Only a cancellation is news for the patient; the other changes are internal.
    if (next === 'cancelled') {
      const data = await getEmailData(tx, id);
      if (data) await recordEmail(tx, id, cancellationEmail(data, 'clinic'));
    }
    return true;
  });
}

/** Busy periods for rescheduling: everyone else's active appointments. */
export async function getBusyExcept(appointmentId: number, from: Date, to: Date) {
  return db
    .select({ startsAt: appointments.startsAt, endsAt: appointments.endsAt })
    .from(appointments)
    .where(
      and(
        ne(appointments.id, appointmentId),
        inArray(appointments.status, activeStatuses),
        lt(appointments.startsAt, to),
        gt(appointments.endsAt, from),
      ),
    );
}

/**
 * Moves an active, upcoming appointment and records the email that tells the
 * patient, in one transaction. The exclusion constraint still guards overlaps.
 */
export async function rescheduleAppointment(
  id: number,
  startsAt: Date,
  endsAt: Date,
  now: Date,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(appointments)
      .set({ startsAt, endsAt })
      .where(
        and(
          eq(appointments.id, id),
          inArray(appointments.status, activeStatuses),
          gt(appointments.startsAt, now),
        ),
      )
      .returning({ id: appointments.id });
    if (!updated) return false;

    const data = await getEmailData(tx, id);
    if (data) await recordEmail(tx, id, rescheduleEmail(data));
    return true;
  });
}

/** Patients with their visit counts, last visit and next appointment; optionally filtered. */
export async function searchPatients(query: string, now: Date) {
  const pattern = `%${query.replace(/[%_\\]/g, '\\$&')}%`;
  return db
    .select({
      id: patients.id,
      fullName: patients.fullName,
      email: patients.email,
      phone: patients.phone,
      total: count(appointments.id),
      lastVisit:
        sql<Date | null>`max(${appointments.startsAt}) filter (where ${appointments.status} = 'completed')`.mapWith(
          (value) => (value ? new Date(value) : null),
        ),
      nextVisit:
        sql<Date | null>`min(${appointments.startsAt}) filter (where ${appointments.status} in ('pending', 'confirmed') and ${appointments.startsAt} > ${now})`.mapWith(
          (value) => (value ? new Date(value) : null),
        ),
    })
    .from(patients)
    .leftJoin(appointments, eq(appointments.patientId, patients.id))
    .where(
      query ? or(ilike(patients.fullName, pattern), ilike(patients.email, pattern)) : undefined,
    )
    .groupBy(patients.id)
    .orderBy(asc(patients.fullName))
    .limit(100);
}

export async function getPatientWithHistory(id: number) {
  const [patient] = await db.select().from(patients).where(eq(patients.id, id));
  if (!patient) return undefined;
  const history = await db
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      status: appointments.status,
      serviceName: services.name,
      priceCents: services.priceCents,
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(eq(appointments.patientId, id))
    .orderBy(desc(appointments.startsAt));
  return { patient, history };
}

/* Settings */

export async function getAllServices() {
  return db.select().from(services).orderBy(asc(services.sortOrder), asc(services.name));
}

export async function getShifts() {
  return db
    .select({
      weekday: businessHours.weekday,
      opensAt: businessHours.opensAt,
      closesAt: businessHours.closesAt,
    })
    .from(businessHours)
    .orderBy(asc(businessHours.weekday), asc(businessHours.opensAt));
}

/** Replaces the whole weekly schedule in one transaction: all or nothing. */
export async function replaceShifts(
  shifts: { weekday: number; opensAt: string; closesAt: string }[],
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(businessHours);
    if (shifts.length > 0) await tx.insert(businessHours).values(shifts);
  });
}

export async function getUpcomingTimeOff(now: Date) {
  return db.select().from(timeOff).where(gt(timeOff.endsAt, now)).orderBy(asc(timeOff.startsAt));
}

/** How many active appointments fall inside a period (to warn before closing those days). */
export async function countActiveAppointmentsBetween(from: Date, to: Date): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(appointments)
    .where(
      and(
        inArray(appointments.status, activeStatuses),
        lt(appointments.startsAt, to),
        gt(appointments.endsAt, from),
      ),
    );
  return row?.total ?? 0;
}
