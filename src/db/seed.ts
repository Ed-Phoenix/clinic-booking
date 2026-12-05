import { count, sql } from 'drizzle-orm';
import { clinic } from '../config/clinic';
import { demoStaff } from '../config/demo';
import { hashPassword } from '../lib/passwords';
import { addDays, addMinutes, isoWeekday, todayIn, zonedTimeToUtc } from '../lib/time';
import type { Db } from './create-db';
import {
  appointments,
  businessHours,
  patients,
  services,
  timeOff,
  type AppointmentStatus,
} from './schema';

/*
 * Demo data for the fictitious practice. Every name is made up and every
 * email uses example.com, a domain reserved for examples (RFC 2606), so no
 * message can ever reach a real person.
 *
 * Appointments are placed relative to "today", so the demo always shows a
 * recent past (for reports) and an upcoming week (for the schedule).
 */

const demoServices = [
  {
    name: 'Consulta general',
    description: 'Valoración médica para síntomas nuevos o malestares comunes.',
    durationMinutes: 30,
    priceCents: 50_000,
    sortOrder: 1,
  },
  {
    name: 'Consulta de seguimiento',
    description: 'Revisión de un tratamiento en curso o de resultados de estudios.',
    durationMinutes: 20,
    priceCents: 35_000,
    sortOrder: 2,
  },
  {
    name: 'Chequeo preventivo',
    description: 'Revisión general anual con toma de signos vitales.',
    durationMinutes: 45,
    priceCents: 75_000,
    sortOrder: 3,
  },
  {
    name: 'Certificado médico',
    description: 'Certificado de salud para la escuela, el trabajo o el deporte.',
    durationMinutes: 15,
    priceCents: 30_000,
    sortOrder: 4,
  },
];

/** Monday to Friday with a lunch break, Saturday morning, Sunday closed. */
const weekdayShifts = [
  { opensAt: '09:00', closesAt: '14:00' },
  { opensAt: '16:00', closesAt: '19:00' },
];
const demoHours = [
  ...[1, 2, 3, 4, 5].flatMap((weekday) => weekdayShifts.map((shift) => ({ weekday, ...shift }))),
  { weekday: 6, opensAt: '09:00', closesAt: '13:00' },
];

const demoPatientNames = [
  'Ana Torres Medina',
  'Luis Hernández Ruiz',
  'María Fernanda Castillo',
  'Jorge Ramírez Soto',
  'Sofía Morales Vega',
  'Carlos Jiménez Rojas',
  'Valeria Ortega Lara',
  'Diego Navarro Cruz',
  'Daniela Flores Ibarra',
  'Ricardo Mendoza Salas',
  'Paola Guerrero Ríos',
  'Fernando Aguilar Paz',
];

/** `María Fernanda Castillo` -> `maria.fernanda@example.com`. */
function demoEmail(fullName: string): string {
  const [first, second] = fullName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // strip accents
    .toLowerCase()
    .split(' ');
  return `${first}.${second}@example.com`;
}

/*
 * Start times of the booked slots. They are at least an hour apart and the
 * longest service lasts 45 minutes, so seeded appointments never overlap and
 * always end before closing time.
 */
const weekdaySlots = ['09:00', '10:00', '11:00', '12:30', '16:00', '17:00', '18:00'];
const saturdaySlots = ['09:00', '10:00', '11:00', '12:00'];

/** Eight weeks of history, enough for the reports to show a trend. */
const DAYS_BACK = 56;
const DAYS_AHEAD = 10;

/**
 * Which service each booked slot gets, as indexes into `demoServices`:
 * general consultations are the most common, certificates the least. Not
 * derived from the hash alone, which also decides which slots stay empty.
 */
const serviceMix = [0, 1, 0, 2, 0, 1, 3];

/** Deterministic "random" number for a slot, so every reset produces the same pattern. */
function slotHash(dayOffset: number, slotIndex: number): number {
  return Math.abs((dayOffset + 31) * 7 + slotIndex * 13) % 17;
}

function pastStatus(hash: number): AppointmentStatus {
  if (hash === 3) return 'no_show';
  if (hash === 5) return 'cancelled';
  return 'completed';
}

function futureStatus(hash: number): AppointmentStatus {
  if (hash === 4) return 'cancelled';
  return hash % 2 === 0 ? 'confirmed' : 'pending';
}

/**
 * Creates the public demo account of the staff panel, or resets its name and
 * password if it exists. Separate from the demo data so that resetting the
 * data never logs anyone out, and so production gets the account even though
 * its data was seeded before the panel existed.
 */
export async function ensureDemoStaff(db: Db): Promise<void> {
  const passwordHash = await hashPassword(demoStaff.password);
  await db.execute(sql`
    insert into staff_users (full_name, email, password_hash)
    values (${demoStaff.fullName}, ${demoStaff.email}, ${passwordHash})
    on conflict ((lower(email))) do update
      set full_name = excluded.full_name, password_hash = excluded.password_hash
  `);
}

/** True when the database already has the demo catalog. */
export async function hasDemoData(db: Db): Promise<boolean> {
  const [row] = await db.select({ total: count() }).from(services);
  return (row?.total ?? 0) > 0;
}

/**
 * Deletes every row and inserts the demo data again, in one transaction.
 * Rate-limit counters go too: a fresh demo starts with nobody blocked.
 */
export async function seedDemoData(db: Db, now: Date = new Date()): Promise<void> {
  const { timeZone } = clinic;
  const today = todayIn(timeZone, now);

  await db.transaction(async (tx) => {
    await tx.execute(
      sql`truncate table outbox_emails, appointments, patients, time_off, business_hours, services, rate_limits restart identity`,
    );

    const serviceRows = await tx.insert(services).values(demoServices).returning();
    await tx.insert(businessHours).values(demoHours);

    const patientRows = await tx
      .insert(patients)
      .values(demoPatientNames.map((fullName) => ({ fullName, email: demoEmail(fullName) })))
      .returning({ id: patients.id });

    // A whole day closed, just after the seeded appointments.
    const closedDay = addDays(today, DAYS_AHEAD + 2);
    await tx.insert(timeOff).values({
      startsAt: zonedTimeToUtc(closedDay, '00:00', timeZone),
      endsAt: zonedTimeToUtc(addDays(closedDay, 1), '00:00', timeZone),
      reason: 'Capacitación médica',
    });

    const rows: (typeof appointments.$inferInsert)[] = [];
    for (let dayOffset = -DAYS_BACK; dayOffset <= DAYS_AHEAD; dayOffset++) {
      const date = addDays(today, dayOffset);
      const weekday = isoWeekday(date);
      if (weekday === 7) continue; // closed on Sundays
      const slots = weekday === 6 ? saturdaySlots : weekdaySlots;

      slots.forEach((slot, slotIndex) => {
        const hash = slotHash(dayOffset, slotIndex);
        const startsAt = zonedTimeToUtc(date, slot, timeZone);
        const isPast = startsAt < now;
        // The past looks busy, and busier lately (the practice is growing);
        // the future keeps free slots to book.
        const quieterBack = Math.floor(-dayOffset / 21);
        if (isPast ? hash % 4 === 0 || hash % 7 < quieterBack : hash % 3 !== 0) return;

        const service = serviceRows[serviceMix[(hash + slotIndex) % serviceMix.length]!]!;
        const patient = patientRows[(rows.length * 5) % patientRows.length]!;
        rows.push({
          patientId: patient.id,
          serviceId: service.id,
          startsAt,
          endsAt: addMinutes(startsAt, service.durationMinutes),
          status: isPast ? pastStatus(hash) : futureStatus(hash),
        });
      });
    }
    await tx.insert(appointments).values(rows);
  });
}
