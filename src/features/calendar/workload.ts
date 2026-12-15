import { addDays, parseDate, toLocalDateString } from "@/lib/dates";
import type { Priority } from "@/types";

/** The slice of a task the calendar needs. */
export interface CalendarTask {
  id: string;
  project_id: string;
  title: string;
  priority: Priority;
  start_date: string | null;
  due_date: string | null;
  completed_at: string | null;
  recurrence_type: string;
}

/**
 * Effort points per task by priority. A rough stand-in for effort: the app
 * has no estimate field, and higher-priority work usually demands more
 * attention on the day.
 */
export const PRIORITY_POINTS: Record<Priority, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 5,
};

export const DEFAULT_CAPACITY = 6;

/** Longer spans are spread over this many days at most, ending on the due day. */
const MAX_SPAN_DAYS = 60;

export type LoadLevel = "none" | "light" | "steady" | "full" | "over";

export interface DayLoad {
  /** Effort points landing on the day (spread tasks contribute a share). */
  points: number;
  /** Open tasks due (or, with no due date, starting) on the day. */
  dueCount: number;
  /** Open overdue tasks whose load was moved onto today. */
  overdueCount: number;
}

/** The calendar day a task is shown on: its due date, else its start date. */
export function anchorDate(task: Pick<CalendarTask, "start_date" | "due_date">): string | null {
  return task.due_date ?? task.start_date;
}

export function isScheduled(task: Pick<CalendarTask, "start_date" | "due_date">): boolean {
  return anchorDate(task) !== null;
}

function daysBetween(a: Date, b: Date): number {
  // Round: DST days are 23 or 25 hours long.
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

/**
 * Effort points per local calendar day (YYYY-MM-DD) for the open tasks.
 *
 * A task's points are spread evenly over its start → due span (a task with
 * only one date lands on that day). Open tasks due before `today` are
 * counted on `today` in full: that work hasn't gone away, and leaving it on
 * a past day would hide it.
 */
export function computeDayLoads(tasks: CalendarTask[], today: Date): Map<string, DayLoad> {
  const loads = new Map<string, DayLoad>();
  const todayKey = toLocalDateString(today);
  const entry = (key: string) => {
    let load = loads.get(key);
    if (!load) {
      load = { points: 0, dueCount: 0, overdueCount: 0 };
      loads.set(key, load);
    }
    return load;
  };

  for (const task of tasks) {
    if (task.completed_at) continue;
    const anchor = parseDate(anchorDate(task));
    if (!anchor) continue;
    const points = PRIORITY_POINTS[task.priority];

    if (anchor < today) {
      const load = entry(todayKey);
      load.points += points;
      load.overdueCount += 1;
      continue;
    }

    entry(toLocalDateString(anchor)).dueCount += 1;

    const start = parseDate(task.start_date);
    let from = start && start < anchor ? start : anchor;
    // Work scheduled to have started in the past still has to happen from
    // today on.
    if (from < today) from = today;
    let span = daysBetween(from, anchor) + 1;
    if (span > MAX_SPAN_DAYS) {
      from = addDays(anchor, -(MAX_SPAN_DAYS - 1));
      span = MAX_SPAN_DAYS;
    }
    const share = points / span;
    for (let i = 0; i < span; i++) entry(toLocalDateString(addDays(from, i))).points += share;
  }
  return loads;
}

export function loadLevel(points: number, capacity: number): LoadLevel {
  if (points <= 0) return "none";
  const ratio = points / Math.max(capacity, 1);
  if (ratio > 1) return "over";
  if (ratio > 0.75) return "full";
  if (ratio > 0.4) return "steady";
  return "light";
}

export interface Rebalance {
  /** An over-capacity day. */
  from: string;
  fromPoints: number;
  /** The lightest nearby weekday to move work to. */
  to: string;
  toPoints: number;
}

/**
 * The lightest weekday within a week either side of `day` (never before
 * `today`) that still has room under `capacity`, closest first on ties.
 */
export function lightestNearbyDay(
  loads: Map<string, DayLoad>,
  capacity: number,
  today: Date,
  day: Date
): { day: string; points: number } | null {
  let best: { day: Date; points: number; distance: number } | null = null;
  for (let offset = -7; offset <= 7; offset++) {
    if (offset === 0) continue;
    const candidate = addDays(day, offset);
    if (candidate < today) continue;
    const dow = candidate.getDay();
    if (dow === 0 || dow === 6) continue;
    const points = loads.get(toLocalDateString(candidate))?.points ?? 0;
    if (points >= capacity) continue;
    const distance = Math.abs(offset);
    if (!best || points < best.points || (points === best.points && distance < best.distance)) {
      best = { day: candidate, points, distance };
    }
  }
  return best && { day: toLocalDateString(best.day), points: best.points };
}

/**
 * For each over-capacity day from `today` to `until`, where to move work:
 * see lightestNearbyDay. Busiest days first.
 */
export function suggestRebalances(
  loads: Map<string, DayLoad>,
  capacity: number,
  today: Date,
  until: Date,
  limit = 3
): Rebalance[] {
  const overloaded: { day: Date; points: number }[] = [];
  for (let d = today; d <= until; d = addDays(d, 1)) {
    const points = loads.get(toLocalDateString(d))?.points ?? 0;
    if (points > capacity) overloaded.push({ day: d, points });
  }
  overloaded.sort((a, b) => b.points - a.points);

  const result: Rebalance[] = [];
  for (const { day, points } of overloaded) {
    const target = lightestNearbyDay(loads, capacity, today, day);
    if (target) {
      result.push({
        from: toLocalDateString(day),
        fromPoints: points,
        to: target.day,
        toPoints: target.points,
      });
    }
    if (result.length >= limit) break;
  }
  return result;
}

/**
 * The date changes that move a task's calendar day to `target`
 * (YYYY-MM-DD): the due date moves there and the start date keeps its
 * offset; a start-only task's start moves; an unscheduled task gets a due
 * date.
 */
export function rescheduleUpdates(
  task: Pick<CalendarTask, "start_date" | "due_date">,
  target: string
): { start_date?: string | null; due_date?: string | null } {
  const targetDate = parseDate(target)!;
  if (task.due_date) {
    const due = parseDate(task.due_date)!;
    const start = parseDate(task.start_date);
    const updates: { start_date?: string; due_date: string } = { due_date: target };
    if (start) updates.start_date = toLocalDateString(addDays(targetDate, daysBetween(due, start)));
    return updates;
  }
  if (task.start_date) return { start_date: target };
  return { due_date: target };
}

/** The 6-week (42-day) grid of a month view, starting on `weekStartsOn`. */
export function monthGrid(month: Date, weekStartsOn = 1): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const lead = (first.getDay() - weekStartsOn + 7) % 7;
  const start = addDays(first, -lead);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

/** The 7 days of the week containing `day`. */
export function weekDays(day: Date, weekStartsOn = 1): Date[] {
  const lead = (day.getDay() - weekStartsOn + 7) % 7;
  const start = addDays(day, -lead);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}
