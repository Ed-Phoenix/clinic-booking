import type { AppointmentStatus } from '../db/schema';

/*
 * The appointment lifecycle as data: which status can follow which, and when.
 *
 *   pending ──> confirmed ──> completed
 *      │            │    └──> no_show
 *      └──> cancelled <──┘
 *
 * Final statuses (cancelled, completed, no_show) never change again.
 */

export const statusLabels: Record<AppointmentStatus, { text: string; class: string }> = {
  pending: { text: 'Pendiente', class: 'bg-amber-100 text-amber-900' },
  confirmed: { text: 'Confirmada', class: 'bg-emerald-100 text-emerald-900' },
  cancelled: { text: 'Cancelada', class: 'bg-slate-200 text-slate-800' },
  completed: { text: 'Atendida', class: 'bg-sky-100 text-sky-900' },
  no_show: { text: 'No asistió', class: 'bg-rose-100 text-rose-900' },
};

const transitions: Record<AppointmentStatus, AppointmentStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['cancelled', 'completed', 'no_show'],
  cancelled: [],
  completed: [],
  no_show: [],
};

/** Outcomes only make sense once the appointment time has come. */
const afterStartOnly: AppointmentStatus[] = ['completed', 'no_show'];
/** Plans can only change while the appointment is still ahead. */
const beforeStartOnly: AppointmentStatus[] = ['confirmed', 'cancelled'];

/** The statuses the staff can move an appointment to right now. */
export function nextStatuses(
  current: AppointmentStatus,
  startsAt: Date,
  now: Date,
): AppointmentStatus[] {
  const started = startsAt <= now;
  return transitions[current].filter((next) =>
    started ? !beforeStartOnly.includes(next) : !afterStartOnly.includes(next),
  );
}

/** The statuses an appointment must be in for `next` to be allowed. */
export function statusesThatCanBecome(next: AppointmentStatus): AppointmentStatus[] {
  return (Object.keys(transitions) as AppointmentStatus[]).filter((from) =>
    transitions[from].includes(next),
  );
}

export function isAfterStartOnly(status: AppointmentStatus): boolean {
  return afterStartOnly.includes(status);
}

/** Wording of the button that moves an appointment to each status. */
export const actionLabels: Partial<Record<AppointmentStatus, string>> = {
  confirmed: 'Confirmar',
  cancelled: 'Cancelar',
  completed: 'Atendida',
  no_show: 'No asistió',
};
