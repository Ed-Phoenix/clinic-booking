import { ActionError, defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { clinic } from '../config/clinic';
import {
  cancelAppointmentByTokenHash,
  createBooking,
  getAvailabilityData,
  getBookableServices,
  isSlotTakenError,
} from '../db/queries/booking';
import { confirmationEmail } from '../lib/emails';
import { availableSlots, bookingRules } from '../lib/slots';
import { addDays, todayIn, zonedTimeToUtc } from '../lib/time';
import { createManageToken, hashToken, isWellFormedToken } from '../lib/tokens';
import { panel } from './panel';
import { enforceRateLimit } from './rate-limit';

/*
 * Server actions: typed functions that HTML forms post to. Astro validates
 * the form data against the Zod schema before the handler runs, and returns
 * the field errors to the page so it can show them next to each input.
 */

/**
 * An empty optional input reaches the schema as "" or, after Astro parses the
 * form for an optional field, as null: treat both as missing.
 */
const optionalText = (schema: z.ZodType<string>) =>
  z.preprocess((value) => (value === '' || value === null ? undefined : value), schema.optional());

const bookingInput = z.object({
  serviceId: z.coerce.number().int().positive(),
  date: z.iso.date(),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  fullName: z
    .string()
    .trim()
    .min(3, 'Escribe tu nombre completo.')
    .max(100, 'El nombre es demasiado largo.'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, 'El correo es demasiado largo.')
    .pipe(z.email('Escribe un correo válido, por ejemplo nombre@correo.com.')),
  phone: optionalText(
    z
      .string()
      .trim()
      .max(25, 'El teléfono es demasiado largo.')
      .refine((value) => {
        const digits = value.replace(/\D/g, '').length;
        return /^\+?[\d\s().-]+$/.test(value) && digits >= 10 && digits <= 15;
      }, 'Escribe un teléfono de 10 dígitos, o déjalo vacío.'),
  ),
  // A checkbox: present means accepted.
  privacy: z
    .boolean()
    .refine((accepted) => accepted, 'Necesitamos que aceptes el aviso de privacidad.'),
});

export const server = {
  // Staff panel actions, called as `actions.panel.<name>`.
  panel,

  book: defineAction({
    accept: 'form',
    input: bookingInput,
    handler: async (input, context) => {
      await enforceRateLimit(context, 'book');
      const now = new Date();
      const { timeZone } = clinic;

      const service = (await getBookableServices()).find(({ id }) => id === input.serviceId);
      if (!service) {
        throw new ActionError({
          code: 'NOT_FOUND',
          message: 'Ese servicio ya no está disponible.',
        });
      }

      const today = todayIn(timeZone, now);
      const lastDay = addDays(today, bookingRules.windowDays - 1);
      if (input.date < today || input.date > lastDay) {
        throw new ActionError({
          code: 'BAD_REQUEST',
          message: 'Elige una fecha dentro de las próximas tres semanas.',
        });
      }

      // Recompute the free slots on the server: the browser's choice is
      // only a request, never trusted as available.
      const dayStart = zonedTimeToUtc(input.date, '00:00', timeZone);
      const dayEnd = zonedTimeToUtc(addDays(input.date, 1), '00:00', timeZone);
      const data = await getAvailabilityData(dayStart, dayEnd);
      const slot = availableSlots({
        date: input.date,
        durationMinutes: service.durationMinutes,
        ...data,
        now,
        timeZone,
      }).find(({ time }) => time === input.time);
      if (!slot) {
        throw new ActionError({
          code: 'CONFLICT',
          message: 'Ese horario ya no está disponible. Elige otro, por favor.',
        });
      }

      const { token, hash } = createManageToken();
      const confirmation = confirmationEmail(
        {
          patientName: input.fullName,
          patientEmail: input.email,
          serviceName: service.name,
          durationMinutes: service.durationMinutes,
          priceCents: service.priceCents,
          startsAt: slot.startsAt,
        },
        new URL(`/cita/${token}`, context.url.origin).href,
      );
      try {
        await createBooking(
          {
            serviceId: service.id,
            startsAt: slot.startsAt,
            endsAt: slot.endsAt,
            fullName: input.fullName,
            email: input.email,
            phone: input.phone ?? null,
            manageTokenHash: hash,
          },
          confirmation,
        );
      } catch (error) {
        // Someone else booked an overlapping slot between our check and our
        // insert: the database's exclusion constraint stopped the second one.
        if (isSlotTakenError(error)) {
          throw new ActionError({
            code: 'CONFLICT',
            message: 'Alguien acaba de reservar ese horario. Elige otro, por favor.',
          });
        }
        throw error;
      }

      return { token };
    },
  }),

  cancel: defineAction({
    accept: 'form',
    input: z.object({ token: z.string() }),
    handler: async ({ token }, context) => {
      await enforceRateLimit(context, 'cancel');
      const cancelled =
        isWellFormedToken(token) &&
        (await cancelAppointmentByTokenHash(hashToken(token), new Date()));
      if (!cancelled) {
        throw new ActionError({
          code: 'BAD_REQUEST',
          message: 'Esta cita ya no se puede cancelar.',
        });
      }
      return { cancelled: true };
    },
  }),
};
