import { and, asc, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import { cancellationEmail, type OutgoingEmail } from '../../lib/emails';
import { db } from '../client';
import { getEmailData, recordEmail } from './outbox';
import {
  appointments,
  businessHours,
  patients,
  services,
  timeOff,
  type AppointmentStatus,
} from '../schema';

/** Statuses that hold their time slot (same rule as the exclusion constraint). */
export const activeStatuses: AppointmentStatus[] = ['pending', 'confirmed'];

export async function getBookableServices() {
  return db
    .select()
    .from(services)
    .where(eq(services.isActive, true))
    .orderBy(asc(services.sortOrder), asc(services.name));
}

/** Weekly hours, plus closures and taken slots that overlap [from, to). */
export async function getAvailabilityData(from: Date, to: Date) {
  const [shifts, closures, busy] = await Promise.all([
    db
      .select({
        weekday: businessHours.weekday,
        opensAt: businessHours.opensAt,
        closesAt: businessHours.closesAt,
      })
      .from(businessHours),
    db
      .select({ startsAt: timeOff.startsAt, endsAt: timeOff.endsAt })
      .from(timeOff)
      .where(and(lt(timeOff.startsAt, to), gt(timeOff.endsAt, from))),
    db
      .select({ startsAt: appointments.startsAt, endsAt: appointments.endsAt })
      .from(appointments)
      .where(
        and(
          inArray(appointments.status, activeStatuses),
          lt(appointments.startsAt, to),
          gt(appointments.endsAt, from),
        ),
      ),
  ]);
  return { shifts, closures, busy };
}

/** PostgreSQL error codes we react to. */
const EXCLUSION_VIOLATION = '23P01';

/** True when the error is the "appointments overlap" constraint firing. */
export function isSlotTakenError(error: unknown): boolean {
  // Drizzle wraps driver errors; the PostgreSQL code is on the error or its cause.
  const codeOf = (value: unknown): unknown =>
    typeof value === 'object' && value !== null && 'code' in value ? value.code : undefined;
  const cause =
    typeof error === 'object' && error !== null && 'cause' in error ? error.cause : undefined;
  return codeOf(error) === EXCLUSION_VIOLATION || codeOf(cause) === EXCLUSION_VIOLATION;
}

/**
 * Creates the patient (or reuses the one with the same email), the
 * appointment and its confirmation email, in one transaction: either all
 * three exist or none does. Throws when the slot was taken in the meantime:
 * check it with `isSlotTakenError`.
 */
export async function createBooking(
  booking: {
    serviceId: number;
    startsAt: Date;
    endsAt: Date;
    fullName: string;
    email: string;
    phone: string | null;
    manageTokenHash: string;
  },
  confirmation: OutgoingEmail,
): Promise<void> {
  await db.transaction(async (tx) => {
    // Upsert by email. An existing patient's name and phone are kept on
    // purpose: otherwise anyone who knows an email could overwrite them.
    // The no-op update makes RETURNING give back the id in both cases.
    const { rows } = await tx.execute<{ id: number }>(sql`
      insert into patients (full_name, email, phone)
      values (${booking.fullName}, ${booking.email}, ${booking.phone})
      on conflict ((lower(email))) do update set email = patients.email
      returning id
    `);
    const patientId = rows[0]?.id;
    if (patientId === undefined) throw new Error('Patient upsert returned no id');

    const [appointment] = await tx
      .insert(appointments)
      .values({
        patientId,
        serviceId: booking.serviceId,
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        status: 'confirmed',
        manageTokenHash: booking.manageTokenHash,
      })
      .returning({ id: appointments.id });
    if (!appointment) throw new Error('Appointment insert returned no id');

    await recordEmail(tx, appointment.id, confirmation);
  });
}

/** The appointment behind a "manage your appointment" link, with its service and patient. */
export async function findAppointmentByTokenHash(tokenHash: string) {
  const [row] = await db
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      status: appointments.status,
      serviceName: services.name,
      durationMinutes: services.durationMinutes,
      priceCents: services.priceCents,
      patientName: patients.fullName,
      patientEmail: patients.email,
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .where(eq(appointments.manageTokenHash, tokenHash));
  return row;
}

/**
 * Cancels an upcoming, active appointment and records the cancellation
 * email, in one transaction. Returns false when there was nothing to cancel
 * (unknown link, already cancelled, or already started). The conditions live
 * in the UPDATE itself, so two clicks cannot race.
 */
export async function cancelAppointmentByTokenHash(tokenHash: string, now: Date): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(appointments)
      .set({ status: 'cancelled' })
      .where(
        and(
          eq(appointments.manageTokenHash, tokenHash),
          inArray(appointments.status, activeStatuses),
          gt(appointments.startsAt, now),
        ),
      )
      .returning({ id: appointments.id });
    if (!updated) return false;

    const data = await getEmailData(tx, updated.id);
    if (data) await recordEmail(tx, updated.id, cancellationEmail(data, 'patient'));
    return true;
  });
}
