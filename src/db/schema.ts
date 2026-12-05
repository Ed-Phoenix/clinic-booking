import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

/*
 * Database schema. Property names are camelCase in TypeScript and become
 * snake_case columns in PostgreSQL (`casing: 'snake_case'` in the Drizzle
 * config and client), e.g. `durationMinutes` -> `duration_minutes`.
 *
 * Rules that protect the data live here as CHECK constraints, so they hold
 * no matter which code writes to the database. One rule Drizzle cannot
 * express, "no two active appointments overlap", is an exclusion constraint
 * added by hand in `drizzle/0001_appointments_no_overlap.sql`.
 */

/** Auto-incrementing primary key (SQL-standard identity column). */
const id = () => integer().primaryKey().generatedAlwaysAsIdentity();

/** A point in time stored in UTC, returned as a JavaScript `Date`. */
const instant = () => timestamp({ withTimezone: true });

/** What the practice offers: shown to patients and used to size each appointment. */
export const services = pgTable(
  'services',
  {
    id: id(),
    name: text().notNull().unique(),
    description: text().notNull(),
    durationMinutes: integer().notNull(),
    /** Money as whole cents (MXN) in an integer: floats cannot represent 0.10 exactly. */
    priceCents: integer().notNull(),
    /** Retired services stay for the history of past appointments. */
    isActive: boolean().notNull().default(true),
    sortOrder: integer().notNull().default(0),
  },
  (table) => [
    check(
      'services_duration_check',
      sql`${table.durationMinutes} between 5 and 240 and ${table.durationMinutes} % 5 = 0`,
    ),
    check('services_price_check', sql`${table.priceCents} >= 0`),
  ],
);

/**
 * Weekly opening hours in the clinic's local time. A day can have several
 * rows (e.g. 9:00-14:00 and 16:00-19:00); a day without rows is closed.
 */
export const businessHours = pgTable(
  'business_hours',
  {
    id: id(),
    /** ISO weekday: 1 = Monday ... 7 = Sunday. */
    weekday: smallint().notNull(),
    opensAt: time().notNull(),
    closesAt: time().notNull(),
  },
  (table) => [
    check('business_hours_weekday_check', sql`${table.weekday} between 1 and 7`),
    check('business_hours_range_check', sql`${table.closesAt} > ${table.opensAt}`),
  ],
);

/** Periods when the practice does not take appointments (holidays, vacations). */
export const timeOff = pgTable(
  'time_off',
  {
    id: id(),
    startsAt: instant().notNull(),
    endsAt: instant().notNull(),
    reason: text().notNull(),
  },
  (table) => [check('time_off_range_check', sql`${table.endsAt} > ${table.startsAt}`)],
);

/**
 * Only what is needed to book and confirm a visit. Deliberately no reason
 * for the visit or other clinical data: health data is sensitive personal
 * data under Mexican law (LFPDPPP), so the system does not collect it.
 */
export const patients = pgTable(
  'patients',
  {
    id: id(),
    fullName: text().notNull(),
    email: text().notNull(),
    phone: text(),
    createdAt: instant().notNull().defaultNow(),
  },
  // One patient per email, ignoring case: Ana@x.com and ana@x.com are the same person.
  (table) => [uniqueIndex('patients_email_unique').on(sql`lower(${table.email})`)],
);

/**
 * Lifecycle of an appointment. Only `pending` and `confirmed` hold their
 * time slot; the others free it for someone else.
 */
export const appointmentStatus = pgEnum('appointment_status', [
  'pending',
  'confirmed',
  'cancelled',
  'completed',
  'no_show',
]);

export const appointments = pgTable(
  'appointments',
  {
    id: id(),
    // `restrict`: a patient or service with appointments cannot be deleted.
    patientId: integer()
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    serviceId: integer()
      .notNull()
      .references(() => services.id, { onDelete: 'restrict' }),
    startsAt: instant().notNull(),
    /** Stored, not computed: changing a service's duration must not move past appointments. */
    endsAt: instant().notNull(),
    status: appointmentStatus().notNull().default('pending'),
    /**
     * SHA-256 of the secret in the patient's "manage your appointment" link.
     * Only the hash is stored: someone who reads the database cannot rebuild
     * the links. Null for appointments not booked online.
     */
    manageTokenHash: text().unique('appointments_manage_token_hash_unique'),
    createdAt: instant().notNull().defaultNow(),
    updatedAt: instant()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check('appointments_range_check', sql`${table.endsAt} > ${table.startsAt}`),
    // The schedule is always read by date range.
    index('appointments_starts_at_idx').on(table.startsAt),
    index('appointments_patient_id_idx').on(table.patientId),
  ],
);

/** People who use the staff panel (reception, the doctor). */
export const staffUsers = pgTable(
  'staff_users',
  {
    id: id(),
    fullName: text().notNull(),
    email: text().notNull(),
    /** scrypt hash with its own salt and parameters; never the password itself. */
    passwordHash: text().notNull(),
    createdAt: instant().notNull().defaultNow(),
  },
  (table) => [uniqueIndex('staff_users_email_unique').on(sql`lower(${table.email})`)],
);

/**
 * Logged-in sessions. The browser keeps a random token in a cookie; the
 * database keeps only its SHA-256 as the id, like the appointment links.
 * Deleting a row logs that session out immediately.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: text().primaryKey(),
    userId: integer()
      .notNull()
      .references(() => staffUsers.id, { onDelete: 'cascade' }),
    expiresAt: instant().notNull(),
    createdAt: instant().notNull().defaultNow(),
  },
  (table) => [index('sessions_user_id_idx').on(table.userId)],
);

export const emailKind = pgEnum('email_kind', [
  'confirmation',
  'reminder',
  'cancellation',
  'reschedule',
]);

/**
 * Outbox: every email the system decides to send is first written here, in
 * the same transaction as the change that caused it (a booking, a
 * cancellation...). If the transaction rolls back, no email exists; if it
 * commits, the email cannot be lost. A real deployment would have a worker
 * hand pending rows to an email provider and fill `sentAt`; this demo stops
 * at the outbox and shows it as a simulated inbox in the staff panel.
 */
export const outboxEmails = pgTable(
  'outbox_emails',
  {
    id: id(),
    appointmentId: integer().references(() => appointments.id, { onDelete: 'cascade' }),
    kind: emailKind().notNull(),
    toEmail: text().notNull(),
    subject: text().notNull(),
    /** Plain-text body, with private links masked (see `recordEmail`). */
    bodyText: text().notNull(),
    createdAt: instant().notNull().defaultNow(),
    /** When a provider accepted the email; always null in the demo. */
    sentAt: instant(),
  },
  (table) => [
    // At most one reminder per appointment, even if the nightly job runs twice.
    uniqueIndex('outbox_emails_one_reminder')
      .on(table.appointmentId, table.kind)
      .where(sql`${table.kind} = 'reminder'`),
    index('outbox_emails_created_at_idx').on(table.createdAt),
  ],
);

/**
 * Request counters for rate limiting, one row per client, action and time
 * window. They live in the database because Vercel runs many short-lived
 * function instances: a counter in memory would reset and never be shared.
 */
export const rateLimits = pgTable(
  'rate_limits',
  {
    /** `<action>:<hash of the client's IP>:<window number>`; never the IP itself. */
    key: text().primaryKey(),
    hits: integer().notNull(),
    expiresAt: instant().notNull(),
  },
  (table) => [index('rate_limits_expires_at_idx').on(table.expiresAt)],
);

export type EmailKind = (typeof emailKind.enumValues)[number];
export type StaffUser = typeof staffUsers.$inferSelect;
export type Service = typeof services.$inferSelect;
export type Patient = typeof patients.$inferSelect;
export type Appointment = typeof appointments.$inferSelect;
export type AppointmentStatus = (typeof appointmentStatus.enumValues)[number];
