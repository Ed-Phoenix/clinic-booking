import { desc, eq, sql } from 'drizzle-orm';
import { maskPrivateLinks, type AppointmentEmailData, type OutgoingEmail } from '../../lib/emails';
import { db } from '../client';
import type { Db } from '../create-db';
import { appointments, outboxEmails, patients, services } from '../schema';

/** The database or an open transaction: outbox writes join the caller's transaction. */
type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0];
export type Executor = Db | Transaction;

/**
 * Records an email in the outbox. Private links are masked in the stored
 * copy; a real provider would receive the original `email.text` instead.
 */
export async function recordEmail(
  executor: Executor,
  appointmentId: number,
  email: OutgoingEmail,
): Promise<void> {
  await executor.insert(outboxEmails).values({
    appointmentId,
    kind: email.kind,
    toEmail: email.to,
    subject: email.subject,
    bodyText: maskPrivateLinks(email.text),
  });
}

/** What the email templates need about one appointment. */
export async function getEmailData(
  executor: Executor,
  appointmentId: number,
): Promise<AppointmentEmailData | undefined> {
  const [row] = await executor
    .select({
      patientName: patients.fullName,
      patientEmail: patients.email,
      serviceName: services.name,
      durationMinutes: services.durationMinutes,
      priceCents: services.priceCents,
      startsAt: appointments.startsAt,
    })
    .from(appointments)
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(eq(appointments.id, appointmentId));
  return row;
}

/** Latest emails first, for the simulated inbox. */
export async function getRecentEmails(limit = 50) {
  return db.select().from(outboxEmails).orderBy(desc(outboxEmails.createdAt)).limit(limit);
}

/**
 * Queues a reminder for every active appointment in [from, to) that does not
 * have one yet. Safe to run any number of times: the partial unique index
 * makes a second reminder for the same appointment a no-op.
 */
export async function queueReminders(
  from: Date,
  to: Date,
  build: (data: AppointmentEmailData) => OutgoingEmail,
): Promise<number> {
  const due = await db
    .select({
      id: appointments.id,
      patientName: patients.fullName,
      patientEmail: patients.email,
      serviceName: services.name,
      durationMinutes: services.durationMinutes,
      priceCents: services.priceCents,
      startsAt: appointments.startsAt,
    })
    .from(appointments)
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(
      sql`${appointments.status} in ('pending', 'confirmed')
        and ${appointments.startsAt} >= ${from} and ${appointments.startsAt} < ${to}`,
    );

  let queued = 0;
  for (const { id, ...data } of due) {
    const email = build(data);
    const result = await db.execute(sql`
      insert into outbox_emails (appointment_id, kind, to_email, subject, body_text)
      values (${id}, 'reminder', ${email.to}, ${email.subject}, ${maskPrivateLinks(email.text)})
      on conflict (appointment_id, kind) where kind = 'reminder' do nothing
    `);
    queued += result.rowCount ?? 0;
  }
  return queued;
}
