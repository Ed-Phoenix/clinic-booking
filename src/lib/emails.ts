import { clinic } from '../config/clinic';
import type { EmailKind } from '../db/schema';
import { capitalize, formatClock, formatDuration, formatLongDate, formatPrice } from './format';
import { dateIn, timeIn } from './time';

/*
 * The emails the practice sends, as pure functions: data in, subject and
 * plain text out. No database, no provider, so they are easy to read and test.
 */

export interface AppointmentEmailData {
  patientName: string;
  patientEmail: string;
  serviceName: string;
  durationMinutes: number;
  priceCents: number;
  startsAt: Date;
}

export interface OutgoingEmail {
  kind: EmailKind;
  to: string;
  subject: string;
  text: string;
}

const firstName = (fullName: string) => fullName.split(' ')[0] ?? fullName;
const day = (instant: Date) => capitalize(formatLongDate(dateIn(instant, clinic.timeZone)));
const time = (instant: Date) => formatClock(timeIn(instant, clinic.timeZone));

function details(data: AppointmentEmailData): string[] {
  return [
    `  Servicio:  ${data.serviceName} (${formatDuration(data.durationMinutes)})`,
    `  Día:       ${day(data.startsAt)}`,
    `  Hora:      ${time(data.startsAt)}`,
    `  Costo:     ${formatPrice(data.priceCents)}, se paga en el consultorio`,
    `  Dirección: ${clinic.address}, ${clinic.city}`,
  ];
}

const signature = [
  '',
  `${clinic.name}`,
  'Este es un correo automático de una demostración; el consultorio es ficticio.',
];

export function confirmationEmail(data: AppointmentEmailData, manageUrl: string): OutgoingEmail {
  return {
    kind: 'confirmation',
    to: data.patientEmail,
    subject: `Tu cita está confirmada · ${day(data.startsAt)}, ${time(data.startsAt)}`,
    text: [
      `Hola, ${firstName(data.patientName)}:`,
      '',
      'Tu cita quedó confirmada:',
      '',
      ...details(data),
      '',
      'Para consultarla o cancelarla, usa este enlace privado:',
      manageUrl,
      '',
      'Te pedimos llegar 10 minutos antes.',
      ...signature,
    ].join('\n'),
  };
}

export function reminderEmail(data: AppointmentEmailData): OutgoingEmail {
  return {
    kind: 'reminder',
    to: data.patientEmail,
    subject: `Recordatorio: tu cita es mañana a las ${time(data.startsAt)}`,
    text: [
      `Hola, ${firstName(data.patientName)}:`,
      '',
      'Te recordamos tu cita de mañana:',
      '',
      ...details(data),
      '',
      'Si no puedes asistir, cancélala con el enlace de tu correo de confirmación,',
      'así el horario queda libre para otro paciente.',
      ...signature,
    ].join('\n'),
  };
}

export function cancellationEmail(
  data: AppointmentEmailData,
  cancelledBy: 'patient' | 'clinic',
): OutgoingEmail {
  return {
    kind: 'cancellation',
    to: data.patientEmail,
    subject: `Tu cita del ${formatLongDate(dateIn(data.startsAt, clinic.timeZone))} fue cancelada`,
    text: [
      `Hola, ${firstName(data.patientName)}:`,
      '',
      cancelledBy === 'patient'
        ? 'Confirmamos que cancelaste esta cita:'
        : 'El consultorio tuvo que cancelar esta cita. Lamentamos el inconveniente:',
      '',
      ...details(data),
      '',
      'Puedes agendar una nueva cuando quieras desde nuestra página.',
      ...signature,
    ].join('\n'),
  };
}

export function rescheduleEmail(data: AppointmentEmailData): OutgoingEmail {
  return {
    kind: 'reschedule',
    to: data.patientEmail,
    subject: `Tu cita cambió: ${day(data.startsAt)}, ${time(data.startsAt)}`,
    text: [
      `Hola, ${firstName(data.patientName)}:`,
      '',
      'El consultorio cambió el horario de tu cita. Este es el nuevo:',
      '',
      ...details(data),
      '',
      'El enlace de tu correo de confirmación sigue funcionando para consultarla o cancelarla.',
      ...signature,
    ].join('\n'),
  };
}

/**
 * Hides the secret part of "manage your appointment" links:
 * `/cita/AbCd…` instead of the full token. The stored copy of an email must
 * not undo what hashing the token in the database protects.
 */
export function maskPrivateLinks(text: string): string {
  return text.replace(/\/cita\/([A-Za-z0-9_-]{4})[A-Za-z0-9_-]+/g, '/cita/$1…');
}
