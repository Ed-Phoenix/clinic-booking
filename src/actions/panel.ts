import { ActionError, defineAction, type ActionAPIContext } from 'astro:actions';
import { z } from 'astro/zod';
import { eq, max } from 'drizzle-orm';
import { clinic } from '../config/clinic';
import { db } from '../db/client';
import { queueTomorrowReminders } from '../db/jobs';
import { createSession, findStaffByEmail, SESSION_COOKIE } from '../db/queries/auth';
import { getAvailabilityData, isSlotTakenError } from '../db/queries/booking';
import {
  countActiveAppointmentsBetween,
  getAppointment,
  getBusyExcept,
  rescheduleAppointment,
  replaceShifts,
  setAppointmentStatus,
} from '../db/queries/panel';
import { services, timeOff, appointmentStatus } from '../db/schema';
import { dummyPasswordHash, verifyPassword } from '../lib/passwords';
import { availableSlots } from '../lib/slots';
import { addDays, todayIn, zonedTimeToUtc } from '../lib/time';
import { enforceRateLimit } from './rate-limit';

/*
 * Actions of the staff panel. Every one except `login` starts with
 * `requireUser`: the middleware already protects the panel pages, but actions
 * can also be called directly, so each one checks again (defense in depth).
 */

/** How far ahead the staff can move an appointment. */
export const STAFF_WINDOW_DAYS = 60;

function requireUser(context: ActionAPIContext) {
  if (!context.locals.user) {
    throw new ActionError({ code: 'UNAUTHORIZED', message: 'Tu sesión terminó. Vuelve a entrar.' });
  }
  return context.locals.user;
}

/** PostgreSQL "unique_violation". */
function isUniqueViolation(error: unknown): boolean {
  const code = (value: unknown) =>
    typeof value === 'object' && value !== null && 'code' in value ? value.code : undefined;
  const cause =
    typeof error === 'object' && error !== null && 'cause' in error ? error.cause : null;
  return code(error) === '23505' || code(cause) === '23505';
}

const id = z.coerce.number().int().positive();
const clock = /^([01]\d|2[0-3]):[0-5]\d$/;

export const panel = {
  login: defineAction({
    accept: 'form',
    input: z.object({
      email: z.string().trim().toLowerCase().max(254),
      password: z.string().min(1, 'Escribe tu contraseña.').max(200),
    }),
    handler: async ({ email, password }, context) => {
      // Before any password work: a blocked client does not even cost us a scrypt run.
      await enforceRateLimit(context, 'login');
      const user = await findStaffByEmail(email);
      // Always run scrypt, even for unknown emails, so timing reveals nothing.
      const valid = await verifyPassword(password, user?.passwordHash ?? (await dummyPasswordHash));
      if (!user || !valid) {
        // One message for both cases: do not reveal which emails exist.
        throw new ActionError({
          code: 'UNAUTHORIZED',
          message: 'Correo o contraseña incorrectos.',
        });
      }
      const { token, expiresAt } = await createSession(user.id, new Date());
      context.cookies.set(SESSION_COOKIE, token, {
        httpOnly: true, // JavaScript in the page cannot read it (limits XSS damage)
        secure: import.meta.env.PROD, // HTTPS only in production
        sameSite: 'lax', // not sent on cross-site POSTs (CSRF)
        path: '/',
        expires: expiresAt,
      });
      return { ok: true };
    },
  }),

  setStatus: defineAction({
    accept: 'form',
    input: z.object({ id, status: z.enum(appointmentStatus.enumValues) }),
    handler: async ({ id, status }, context) => {
      requireUser(context);
      const changed = await setAppointmentStatus(id, status, new Date());
      if (!changed) {
        throw new ActionError({
          code: 'CONFLICT',
          message: 'Esa cita ya no admite ese cambio. Revisa su estado actual.',
        });
      }
      return { ok: true };
    },
  }),

  reschedule: defineAction({
    accept: 'form',
    input: z.object({ id, date: z.iso.date(), time: z.string().regex(clock) }),
    handler: async ({ id, date, time }, context) => {
      requireUser(context);
      const now = new Date();
      const { timeZone } = clinic;
      const appointment = await getAppointment(id);
      if (!appointment)
        throw new ActionError({ code: 'NOT_FOUND', message: 'No existe esa cita.' });

      const today = todayIn(timeZone, now);
      if (date < today || date > addDays(today, STAFF_WINDOW_DAYS - 1)) {
        throw new ActionError({ code: 'BAD_REQUEST', message: 'Elige una fecha válida.' });
      }

      const dayStart = zonedTimeToUtc(date, '00:00', timeZone);
      const dayEnd = zonedTimeToUtc(addDays(date, 1), '00:00', timeZone);
      const { shifts, closures } = await getAvailabilityData(dayStart, dayEnd);
      // The appointment's own current slot does not block its new one.
      const busy = await getBusyExcept(id, dayStart, dayEnd);
      const slot = availableSlots({
        date,
        durationMinutes: appointment.durationMinutes,
        shifts,
        closures,
        busy,
        now,
        timeZone,
      }).find((candidate) => candidate.time === time);
      if (!slot) {
        throw new ActionError({ code: 'CONFLICT', message: 'Ese horario ya no está libre.' });
      }

      try {
        const moved = await rescheduleAppointment(id, slot.startsAt, slot.endsAt, now);
        if (!moved) {
          throw new ActionError({
            code: 'CONFLICT',
            message: 'Solo se pueden reprogramar citas activas que aún no empiezan.',
          });
        }
      } catch (error) {
        if (isSlotTakenError(error)) {
          throw new ActionError({ code: 'CONFLICT', message: 'Ese horario se acaba de ocupar.' });
        }
        throw error;
      }
      return { ok: true };
    },
  }),

  saveService: defineAction({
    accept: 'form',
    input: z.object({
      id: id.optional(),
      name: z.string().trim().min(3, 'Escribe un nombre.').max(60),
      description: z.string().trim().min(5, 'Escribe una descripción breve.').max(200),
      durationMinutes: z.coerce
        .number()
        .int()
        .min(5)
        .max(240)
        .refine((value) => value % 5 === 0, 'La duración debe ser múltiplo de 5 minutos.'),
      price: z.coerce.number().min(0).max(100_000),
      isActive: z.boolean(),
    }),
    handler: async ({ id, price, ...fields }, context) => {
      requireUser(context);
      // Pesos from the form, whole cents in the database.
      const values = { ...fields, priceCents: Math.round(price * 100) };
      try {
        if (id) {
          await db.update(services).set(values).where(eq(services.id, id));
        } else {
          const [last] = await db.select({ value: max(services.sortOrder) }).from(services);
          await db.insert(services).values({ ...values, sortOrder: (last?.value ?? 0) + 1 });
        }
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ActionError({
            code: 'CONFLICT',
            message: 'Ya existe un servicio con ese nombre.',
          });
        }
        throw error;
      }
      return { ok: true };
    },
  }),

  /* The weekly schedule form has up to two shifts per day: open-<day>-<shift>, close-<day>-<shift>. */
  saveHours: defineAction({
    accept: 'form',
    handler: async (form: FormData, context) => {
      requireUser(context);
      const dayNames = [
        '',
        'lunes',
        'martes',
        'miércoles',
        'jueves',
        'viernes',
        'sábado',
        'domingo',
      ];
      const shifts: { weekday: number; opensAt: string; closesAt: string }[] = [];
      const errors: string[] = [];

      for (let weekday = 1; weekday <= 7; weekday++) {
        let previousClose = '';
        for (const shift of [1, 2]) {
          const opensAt = String(form.get(`open-${weekday}-${shift}`) ?? '').trim();
          const closesAt = String(form.get(`close-${weekday}-${shift}`) ?? '').trim();
          if (!opensAt && !closesAt) continue;
          const day = dayNames[weekday];
          if (!clock.test(opensAt) || !clock.test(closesAt)) {
            errors.push(`El ${day} necesita hora de apertura y de cierre.`);
          } else if (closesAt <= opensAt) {
            errors.push(`El ${day}, la hora de cierre debe ser después de la de apertura.`);
          } else if (previousClose && opensAt < previousClose) {
            errors.push(`El ${day}, el segundo turno empieza antes de que termine el primero.`);
          } else {
            shifts.push({ weekday, opensAt, closesAt });
            previousClose = closesAt;
          }
        }
      }

      if (errors.length > 0) {
        throw new ActionError({ code: 'BAD_REQUEST', message: errors.join(' ') });
      }
      await replaceShifts(shifts);
      return { ok: true };
    },
  }),

  addTimeOff: defineAction({
    accept: 'form',
    input: z.object({
      from: z.iso.date(),
      to: z.iso.date(),
      reason: z.string().trim().min(3, 'Escribe el motivo.').max(80),
    }),
    handler: async ({ from, to, reason }, context) => {
      requireUser(context);
      const { timeZone } = clinic;
      if (from < todayIn(timeZone)) {
        throw new ActionError({
          code: 'BAD_REQUEST',
          message: 'El cierre no puede empezar en el pasado.',
        });
      }
      if (to < from) {
        throw new ActionError({
          code: 'BAD_REQUEST',
          message: 'La fecha final es antes de la inicial.',
        });
      }
      // Whole days: from the first day's midnight to the midnight after the last day.
      const startsAt = zonedTimeToUtc(from, '00:00', timeZone);
      const endsAt = zonedTimeToUtc(addDays(to, 1), '00:00', timeZone);
      await db.insert(timeOff).values({ startsAt, endsAt, reason });
      // Existing appointments are kept; the staff decides what to do with them.
      return { affected: await countActiveAppointmentsBetween(startsAt, endsAt) };
    },
  }),

  deleteTimeOff: defineAction({
    accept: 'form',
    input: z.object({ id }),
    handler: async ({ id }, context) => {
      requireUser(context);
      await db.delete(timeOff).where(eq(timeOff.id, id));
      return { ok: true };
    },
  }),

  /** The nightly job's reminder step, on demand, so the demo does not have to wait a night. */
  queueReminders: defineAction({
    accept: 'form',
    handler: async (_form: FormData, context) => {
      requireUser(context);
      return { queued: await queueTomorrowReminders() };
    },
  }),
};
