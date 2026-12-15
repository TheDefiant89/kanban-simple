import { describe, expect, it } from "vitest";
import {
  computeDayLoads,
  loadLevel,
  monthGrid,
  rescheduleUpdates,
  suggestRebalances,
  weekDays,
  type CalendarTask,
} from "@/features/calendar/workload";
import { toLocalDateString } from "@/lib/dates";

// Tuesday 15 December 2026.
const today = new Date(2026, 11, 15);

let nextId = 0;
function task(overrides: Partial<CalendarTask>): CalendarTask {
  return {
    id: String(nextId++),
    project_id: "p",
    title: "T",
    priority: "medium",
    start_date: null,
    due_date: null,
    completed_at: null,
    recurrence_type: "none",
    ...overrides,
  };
}

describe("computeDayLoads", () => {
  it("puts a single-date task's points on its day", () => {
    const loads = computeDayLoads([task({ due_date: "2026-12-17", priority: "high" })], today);
    expect(loads.get("2026-12-17")).toEqual({ points: 3, dueCount: 1, overdueCount: 0 });
  });

  it("uses the start date when there is no due date", () => {
    const loads = computeDayLoads([task({ start_date: "2026-12-18" })], today);
    expect(loads.get("2026-12-18")?.points).toBe(2);
  });

  it("spreads a task over its start → due span", () => {
    const loads = computeDayLoads(
      [task({ start_date: "2026-12-16", due_date: "2026-12-19", priority: "critical" })],
      today
    );
    for (const day of ["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"]) {
      expect(loads.get(day)?.points).toBeCloseTo(1.25);
    }
    expect(loads.get("2026-12-19")?.dueCount).toBe(1);
    expect(loads.get("2026-12-16")?.dueCount).toBe(0);
  });

  it("only spreads over the part of a span that is still ahead", () => {
    const loads = computeDayLoads(
      [task({ start_date: "2026-12-01", due_date: "2026-12-16", priority: "low" })],
      today
    );
    expect(loads.get("2026-12-14")).toBeUndefined();
    expect(loads.get("2026-12-15")?.points).toBeCloseTo(0.5);
    expect(loads.get("2026-12-16")?.points).toBeCloseTo(0.5);
  });

  it("moves overdue open work onto today", () => {
    const loads = computeDayLoads([task({ due_date: "2026-12-10", priority: "high" })], today);
    expect(loads.get("2026-12-10")).toBeUndefined();
    expect(loads.get("2026-12-15")).toEqual({ points: 3, dueCount: 0, overdueCount: 1 });
  });

  it("ignores completed and unscheduled tasks", () => {
    const loads = computeDayLoads(
      [task({ due_date: "2026-12-17", completed_at: "2026-12-14T10:00:00Z" }), task({})],
      today
    );
    expect(loads.size).toBe(0);
  });
});

describe("loadLevel", () => {
  it("grades load against capacity", () => {
    expect(loadLevel(0, 6)).toBe("none");
    expect(loadLevel(2, 6)).toBe("light");
    expect(loadLevel(4, 6)).toBe("steady");
    expect(loadLevel(6, 6)).toBe("full");
    expect(loadLevel(7, 6)).toBe("over");
  });
});

describe("suggestRebalances", () => {
  it("suggests the lightest nearby weekday for an overloaded day", () => {
    const tasks = [
      ...Array.from({ length: 4 }, () => task({ due_date: "2026-12-17", priority: "high" })),
      task({ due_date: "2026-12-16", priority: "high" }),
      task({ due_date: "2026-12-18", priority: "low" }),
    ];
    const loads = computeDayLoads(tasks, today);
    const [first] = suggestRebalances(loads, 6, today, new Date(2026, 11, 31));
    expect(first.from).toBe("2026-12-17");
    expect(first.fromPoints).toBe(12);
    // Today (Tue 15th) is empty, a weekday, and the closest empty day.
    expect(first.to).toBe("2026-12-15");
    expect(first.toPoints).toBe(0);
  });

  it("never suggests a weekend or a past day", () => {
    const tasks = Array.from({ length: 3 }, () =>
      task({ due_date: "2026-12-19", priority: "critical" })
    );
    const loads = computeDayLoads(tasks, today);
    const [first] = suggestRebalances(loads, 6, today, new Date(2026, 11, 31));
    const day = new Date(first.to + "T00:00:00");
    expect([0, 6]).not.toContain(day.getDay());
    expect(first.to >= "2026-12-15").toBe(true);
  });

  it("returns nothing when no day is over capacity", () => {
    const loads = computeDayLoads([task({ due_date: "2026-12-17" })], today);
    expect(suggestRebalances(loads, 6, today, new Date(2026, 11, 31))).toEqual([]);
  });
});

describe("rescheduleUpdates", () => {
  it("moves the due date and keeps the start offset", () => {
    expect(
      rescheduleUpdates({ start_date: "2026-12-14", due_date: "2026-12-17" }, "2026-12-22")
    ).toEqual({ start_date: "2026-12-19", due_date: "2026-12-22" });
  });

  it("moves a start-only task's start", () => {
    expect(rescheduleUpdates({ start_date: "2026-12-14", due_date: null }, "2026-12-20")).toEqual({
      start_date: "2026-12-20",
    });
  });

  it("gives an unscheduled task a due date", () => {
    expect(rescheduleUpdates({ start_date: null, due_date: null }, "2026-12-20")).toEqual({
      due_date: "2026-12-20",
    });
  });

  it("crosses month and year boundaries", () => {
    expect(
      rescheduleUpdates({ start_date: "2026-12-30", due_date: "2026-12-31" }, "2027-01-02")
    ).toEqual({ start_date: "2027-01-01", due_date: "2027-01-02" });
  });
});

describe("grids", () => {
  it("builds a Monday-first 6-week month grid", () => {
    const days = monthGrid(new Date(2026, 11, 1)).map(toLocalDateString);
    expect(days).toHaveLength(42);
    expect(days[0]).toBe("2026-11-30"); // Monday
    expect(days[1]).toBe("2026-12-01");
    expect(days[41]).toBe("2027-01-10");
  });

  it("builds the week containing a day", () => {
    const days = weekDays(today).map(toLocalDateString);
    expect(days[0]).toBe("2026-12-14");
    expect(days[6]).toBe("2026-12-20");
  });
});
