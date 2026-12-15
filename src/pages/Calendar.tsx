import { useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Gauge,
  Inbox,
  Lightbulb,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/shared/empty-state";
import { ChipBody, DayDropZone, LoadBar, TaskChip } from "@/features/calendar/calendar-parts";
import { formatPoints, LEVEL_LABELS, LEVEL_STYLES } from "@/features/calendar/levels";
import {
  useCalendarPrefs,
  useCalendarProjects,
  useCalendarTasks,
  useRescheduleTask,
} from "@/features/calendar/use-calendar";
import {
  anchorDate,
  computeDayLoads,
  lightestNearbyDay,
  loadLevel,
  monthGrid,
  PRIORITY_POINTS,
  suggestRebalances,
  weekDays,
  type CalendarTask,
  type DayLoad,
  type LoadLevel,
} from "@/features/calendar/workload";
import { addDays, parseDate, startOfToday, toLocalDateString } from "@/lib/dates";
import { useDocumentTitle } from "@/lib/use-document-title";
import { cn } from "@/lib/utils";
import { PRIORITIES, PRIORITY_LABELS, type Project } from "@/types";

const MONTH_TITLE = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });
const DAY_TITLE = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
});
const SHORT_DAY = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
});
const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_CHIPS = 3;
const EMPTY_LOAD: DayLoad = { points: 0, dueCount: 0, overdueCount: 0 };

function shortDay(key: string): string {
  return SHORT_DAY.format(parseDate(key)!);
}

export default function Calendar() {
  useDocumentTitle("Calendar");
  const { capacity, view, showCompleted, setCapacity, setView, setShowCompleted } =
    useCalendarPrefs();
  const [cursor, setCursor] = useState(() => startOfToday());
  const [selected, setSelected] = useState(() => toLocalDateString(startOfToday()));
  const [projectFilter, setProjectFilter] = useState("all");
  const [dragging, setDragging] = useState<CalendarTask | null>(null);

  const { data: allTasks, isLoading: tasksLoading } = useCalendarTasks();
  const { data: projects, isLoading: projectsLoading } = useCalendarProjects();
  const reschedule = useRescheduleTask();

  const today = startOfToday();
  const todayKey = toLocalDateString(today);

  const projectsById = useMemo(
    () => new Map((projects ?? []).map((p) => [p.id, p] as const)),
    [projects]
  );

  // Tasks in open (unarchived) projects that pass the project filter.
  const tasks = useMemo(
    () =>
      (allTasks ?? []).filter(
        (t) =>
          projectsById.has(t.project_id) &&
          (projectFilter === "all" || t.project_id === projectFilter)
      ),
    [allTasks, projectsById, projectFilter]
  );

  const loads = useMemo(() => computeDayLoads(tasks, today), [tasks, todayKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tasks drawn on each day (their due date, else start date).
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarTask[]>();
    for (const t of tasks) {
      const day = anchorDate(t);
      if (!day || (t.completed_at && !showCompleted)) continue;
      const list = map.get(day) ?? [];
      list.push(t);
      map.set(day, list);
    }
    // Open first, then most important first.
    const rank = (t: CalendarTask) => (t.completed_at ? 100 : 0) - PRIORITY_POINTS[t.priority];
    for (const list of map.values()) list.sort((a, b) => rank(a) - rank(b));
    return map;
  }, [tasks, showCompleted]);

  const unscheduled = useMemo(
    () =>
      tasks
        .filter((t) => !t.completed_at && !anchorDate(t))
        .sort((a, b) => PRIORITY_POINTS[b.priority] - PRIORITY_POINTS[a.priority]),
    [tasks]
  );
  const overdue = useMemo(
    () => tasks.filter((t) => !t.completed_at && anchorDate(t) && anchorDate(t)! < todayKey),
    [tasks, todayKey]
  );

  const days = useMemo(
    () => (view === "month" ? monthGrid(cursor) : weekDays(cursor)),
    [view, cursor]
  );
  const rangeEnd = days[days.length - 1];
  const rangeStart = days[0];

  const suggestions = useMemo(
    () =>
      rangeEnd < today
        ? []
        : suggestRebalances(loads, capacity, rangeStart > today ? rangeStart : today, rangeEnd),
    [loads, capacity, rangeStart, rangeEnd, todayKey] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const overCount = useMemo(
    () =>
      days.filter((d) => d >= today && (loads.get(toLocalDateString(d))?.points ?? 0) > capacity)
        .length,
    [days, loads, capacity, todayKey] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
  );

  const move = (task: CalendarTask, day: string) => {
    if (anchorDate(task) === day) return;
    reschedule.mutate(
      { task, day },
      { onSuccess: () => toast.success(`Moved “${task.title}” to ${shortDay(day)}`) }
    );
  };

  const onDragStart = (e: DragStartEvent) =>
    setDragging((e.active.data.current?.task as CalendarTask) ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const task = e.active.data.current?.task as CalendarTask | undefined;
    const day = e.over?.data.current?.day as string | undefined;
    if (task && day) move(task, day);
  };

  const step = (dir: -1 | 1) =>
    setCursor((c) =>
      view === "month" ? new Date(c.getFullYear(), c.getMonth() + dir, 1) : addDays(c, 7 * dir)
    );
  const goToday = () => {
    setCursor(today);
    setSelected(todayKey);
  };

  const title =
    view === "month"
      ? MONTH_TITLE.format(cursor)
      : `${SHORT_DAY.format(rangeStart)} – ${SHORT_DAY.format(rangeEnd)}`;

  const loading = tasksLoading || projectsLoading;
  const noProjects = !loading && (projects?.length ?? 0) === 0;

  return (
    <DndContext
      sensors={sensors}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
    >
      <div className="mx-auto flex w-full max-w-[1500px] flex-1 flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight">Calendar</h1>
          <p className="text-sm text-muted-foreground">
            Your tasks over time across projects. Shaded days show workload; drag tasks to spread it
            out.
          </p>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" onClick={() => step(-1)} aria-label="Previous">
              <ChevronLeft />
            </Button>
            <Button variant="outline" size="sm" className="h-9" onClick={goToday}>
              Today
            </Button>
            <Button variant="outline" size="icon" onClick={() => step(1)} aria-label="Next">
              <ChevronRight />
            </Button>
          </div>
          <h2 className="font-display min-w-0 flex-1 truncate text-lg font-semibold sm:flex-none sm:px-2">
            {title}
          </h2>

          <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
            <div
              role="radiogroup"
              aria-label="View"
              className="flex rounded-md border border-border p-0.5"
            >
              {(["month", "week"] as const).map((v) => (
                <button
                  key={v}
                  role="radio"
                  aria-checked={view === v}
                  onClick={() => setView(v)}
                  className={cn(
                    "h-8 rounded-[5px] px-3 text-xs font-medium capitalize outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    view === v
                      ? "bg-[color-mix(in_oklch,var(--accent-solid)_16%,transparent)] text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {v}
                </button>
              ))}
            </div>

            <Select value={projectFilter} onValueChange={setProjectFilter}>
              <SelectTrigger className="h-9 w-44" aria-label="Project">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All projects</SelectItem>
                {(projects ?? []).map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
                      {p.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <CapacityControl capacity={capacity} onChange={setCapacity} />

            <div className="flex items-center gap-2 pl-1">
              <Switch
                id="cal-show-completed"
                checked={showCompleted}
                onCheckedChange={setShowCompleted}
              />
              <Label htmlFor="cal-show-completed" className="text-sm font-normal">
                Completed
              </Label>
            </div>
          </div>
        </div>

        {noProjects ? (
          <EmptyState
            icon={CalendarDays}
            title="No projects yet"
            description="Create a project and give tasks due dates to see them here."
          />
        ) : (
          <>
            <Insights
              overCount={overCount}
              overdue={overdue.length}
              unscheduled={unscheduled.length}
              suggestions={suggestions}
              onSelectDay={(day) => {
                setSelected(day);
                const d = parseDate(day)!;
                if (d < rangeStart || d > rangeEnd) setCursor(d);
              }}
            />

            <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
              <div className="min-w-0 flex-1">
                {loading ? (
                  <Skeleton className="h-[560px] rounded-xl" />
                ) : (
                  <CalendarGrid
                    view={view}
                    days={days}
                    month={cursor.getMonth()}
                    todayKey={todayKey}
                    selected={selected}
                    onSelect={setSelected}
                    byDay={byDay}
                    loads={loads}
                    capacity={capacity}
                    projectsById={projectsById}
                  />
                )}
                <Legend />
              </div>

              <aside className="flex w-full shrink-0 flex-col gap-4 lg:sticky lg:top-4 lg:w-80">
                <DayPanel
                  day={selected}
                  today={today}
                  todayKey={todayKey}
                  tasks={tasks}
                  byDay={byDay}
                  overdue={overdue}
                  loads={loads}
                  capacity={capacity}
                  projectsById={projectsById}
                  onMove={move}
                />
                <UnscheduledTray
                  tasks={unscheduled}
                  selected={selected}
                  projectsById={projectsById}
                  onSchedule={move}
                />
              </aside>
            </div>
          </>
        )}
      </div>

      <DragOverlay dropAnimation={null}>
        {dragging && (
          <div className="w-48">
            <ChipBody task={dragging} project={projectsById.get(dragging.project_id)} overlay />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function CapacityControl({
  capacity,
  onChange,
}: {
  capacity: number;
  onChange: (capacity: number) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-9">
          <Gauge /> {capacity} pts/day
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-72 flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cal-capacity">Daily capacity (points)</Label>
          <Input
            id="cal-capacity"
            type="number"
            min={1}
            max={50}
            value={capacity}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n) && n > 0) onChange(n);
            }}
          />
        </div>
        <div className="text-xs text-muted-foreground">
          <p>Each open task counts by priority:</p>
          <ul className="mt-1 grid grid-cols-2 gap-x-3">
            {PRIORITIES.map((p) => (
              <li key={p}>
                {PRIORITY_LABELS[p]}: {PRIORITY_POINTS[p]} pt{PRIORITY_POINTS[p] > 1 ? "s" : ""}
              </li>
            ))}
          </ul>
          <p className="mt-2">
            A task with a start and due date is spread across those days. Overdue work counts on
            today. Days above capacity are flagged as bottlenecks.
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Insights({
  overCount,
  overdue,
  unscheduled,
  suggestions,
  onSelectDay,
}: {
  overCount: number;
  overdue: number;
  unscheduled: number;
  suggestions: ReturnType<typeof suggestRebalances>;
  onSelectDay: (day: string) => void;
}) {
  const stat = (label: string, value: number, tone: "bad" | "warn" | "plain") => (
    <div className="flex min-w-0 flex-col rounded-lg border bg-card px-3 py-2">
      <span
        className={cn(
          "font-display text-xl font-semibold leading-tight",
          value > 0 && tone === "bad" && "text-destructive",
          value > 0 && tone === "warn" && "text-[var(--warning)]"
        )}
      >
        {value}
      </span>
      <span className="truncate text-xs text-muted-foreground">{label}</span>
    </div>
  );
  return (
    <div className="grid grid-cols-3 gap-2 lg:grid-cols-[repeat(3,minmax(0,9rem))_1fr]">
      {stat("Overloaded days", overCount, "bad")}
      {stat("Overdue", overdue, "bad")}
      {stat("Unscheduled", unscheduled, "warn")}
      <div className="col-span-3 flex min-w-0 flex-col gap-1 rounded-lg border bg-card px-3 py-2 lg:col-span-1">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Lightbulb className="h-3.5 w-3.5" /> Rebalance
        </span>
        {suggestions.length === 0 ? (
          <span className="text-sm text-muted-foreground">
            {overCount > 0
              ? "No lighter weekday nearby — consider raising capacity or dropping scope."
              : "Workload fits your capacity in this view."}
          </span>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {suggestions.map((s) => (
              <li key={s.from}>
                <button
                  onClick={() => onSelectDay(s.from)}
                  className="flex flex-wrap items-center gap-1.5 text-left text-sm outline-none hover:underline focus-visible:underline"
                >
                  <span className="font-medium text-destructive">
                    {shortDay(s.from)} ({formatPoints(s.fromPoints)} pts)
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>
                    {shortDay(s.to)} ({formatPoints(s.toPoints)} pts)
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function CalendarGrid({
  view,
  days,
  month,
  todayKey,
  selected,
  onSelect,
  byDay,
  loads,
  capacity,
  projectsById,
}: {
  view: "month" | "week";
  days: Date[];
  month: number;
  todayKey: string;
  selected: string;
  onSelect: (day: string) => void;
  byDay: Map<string, CalendarTask[]>;
  loads: Map<string, DayLoad>;
  capacity: number;
  projectsById: Map<string, Project>;
}) {
  const isWeek = view === "week";
  return (
    <div role="grid" aria-label="Calendar" className="overflow-hidden rounded-xl border bg-card">
      <div
        role="row"
        className={cn(
          "grid grid-cols-7 border-b bg-muted/40 text-[11px] font-medium uppercase tracking-wide text-muted-foreground",
          isWeek && "hidden sm:grid"
        )}
      >
        {WEEKDAY_HEADERS.map((d) => (
          <div key={d} role="columnheader" className="px-2 py-1.5 text-center sm:text-left">
            {d}
          </div>
        ))}
      </div>
      <div role="row" className={cn("grid", isWeek ? "grid-cols-1 sm:grid-cols-7" : "grid-cols-7")}>
        {days.map((date) => {
          const key = toLocalDateString(date);
          const load = loads.get(key) ?? EMPTY_LOAD;
          const level: LoadLevel = loadLevel(load.points, capacity);
          const dayTasks = byDay.get(key) ?? [];
          const outside = !isWeek && date.getMonth() !== month;
          const isToday = key === todayKey;
          const past = key < todayKey;
          const shown = isWeek ? dayTasks : dayTasks.slice(0, MAX_CHIPS);
          const hidden = dayTasks.length - shown.length;
          return (
            <DayDropZone
              key={key}
              day={key}
              onSelect={() => onSelect(key)}
              label={`${DAY_TITLE.format(date)}: ${dayTasks.length} task${dayTasks.length === 1 ? "" : "s"}, ${formatPoints(load.points)} of ${capacity} points, ${LEVEL_LABELS[level]}`}
              className={cn(
                "gap-1 border-b border-r p-1 sm:p-1.5 [&:nth-child(7n)]:border-r-0",
                isWeek ? "min-h-24 sm:min-h-[440px]" : "min-h-16 sm:min-h-[118px]",
                outside && "opacity-45",
                selected === key && "ring-2 ring-inset ring-[var(--ring)]"
              )}
              style={{ background: past ? undefined : LEVEL_STYLES[level].tint }}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={cn(
                    "flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-medium",
                    isToday && "bg-accent-grad text-white",
                    past && !isToday && "text-muted-foreground"
                  )}
                >
                  {isWeek && (
                    <span className="mr-1 sm:hidden">
                      {WEEKDAY_HEADERS[(date.getDay() + 6) % 7]}
                    </span>
                  )}
                  {date.getDate()}
                </span>
                {load.points > 0 && !past && (
                  <span
                    className={cn(
                      "flex items-center gap-0.5 text-[10px] font-semibold tabular-nums",
                      level === "over" ? "text-destructive" : "text-muted-foreground"
                    )}
                    title={`${formatPoints(load.points)} / ${capacity} pts`}
                  >
                    {level === "over" && <AlertTriangle className="h-3 w-3" />}
                    <span className={cn(!isWeek && "hidden sm:inline")}>
                      {formatPoints(load.points)}
                    </span>
                  </span>
                )}
              </div>

              {/* Phones: month cells only fit dots. */}
              {!isWeek && dayTasks.length > 0 && (
                <div className="flex flex-wrap gap-0.5 sm:hidden">
                  {dayTasks.slice(0, 4).map((t) => (
                    <span
                      key={t.id}
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: t.completed_at
                          ? "var(--muted-foreground)"
                          : (projectsById.get(t.project_id)?.color ?? "var(--border)"),
                      }}
                    />
                  ))}
                </div>
              )}

              <div className={cn("flex min-w-0 flex-col gap-0.5", !isWeek && "hidden sm:flex")}>
                {shown.map((t) => (
                  <TaskChip
                    key={t.id}
                    dragId={`grid:${t.id}`}
                    task={t}
                    project={projectsById.get(t.project_id)}
                    compact={!isWeek}
                  />
                ))}
                {hidden > 0 && (
                  <span className="px-1 text-[11px] font-medium text-muted-foreground">
                    +{hidden} more
                  </span>
                )}
              </div>

              {load.overdueCount > 0 && (
                <span className="hidden text-[10px] text-destructive sm:block">
                  incl. {load.overdueCount} overdue
                </span>
              )}

              {!past && level !== "none" && (
                <LoadBar
                  points={load.points}
                  capacity={capacity}
                  level={level}
                  className="mt-auto"
                />
              )}
            </DayDropZone>
          );
        })}
      </div>
    </div>
  );
}

function Legend() {
  const levels: LoadLevel[] = ["light", "steady", "full", "over"];
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {levels.map((l) => (
        <span key={l} className="flex items-center gap-1.5">
          <span
            className="h-3 w-3 rounded-sm border"
            style={{ background: LEVEL_STYLES[l].tint, borderColor: LEVEL_STYLES[l].bar }}
          />
          {LEVEL_LABELS[l]}
        </span>
      ))}
      <span className="hidden sm:inline">· Drag a task onto another day to move it.</span>
    </div>
  );
}

function DayPanel({
  day,
  today,
  todayKey,
  tasks,
  byDay,
  overdue,
  loads,
  capacity,
  projectsById,
  onMove,
}: {
  day: string;
  today: Date;
  todayKey: string;
  tasks: CalendarTask[];
  byDay: Map<string, CalendarTask[]>;
  overdue: CalendarTask[];
  loads: Map<string, DayLoad>;
  capacity: number;
  projectsById: Map<string, Project>;
  onMove: (task: CalendarTask, day: string) => void;
}) {
  const date = parseDate(day)!;
  const load = loads.get(day) ?? EMPTY_LOAD;
  const past = day < todayKey;
  const level = loadLevel(load.points, capacity);
  const due = byDay.get(day) ?? [];

  // Open tasks whose start → due span covers this day but end later.
  const ongoing = tasks.filter(
    (t) => !t.completed_at && t.start_date && t.due_date && t.start_date <= day && t.due_date > day
  );
  const carried = day === todayKey ? overdue : [];

  const target = level === "over" ? lightestNearbyDay(loads, capacity, today, date) : null;

  const section = (label: string, list: CalendarTask[], prefix: string, moveTo?: string) =>
    list.length > 0 && (
      <div className="flex flex-col gap-1">
        <h4 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </h4>
        <ul className="flex flex-col gap-1">
          {list.map((t) => (
            <li key={t.id} className="flex items-center gap-1.5">
              <TaskChip
                dragId={`${prefix}:${t.id}`}
                task={t}
                project={projectsById.get(t.project_id)}
                className="min-w-0 flex-1"
              />
              {moveTo && !t.completed_at && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 shrink-0 px-2 text-[11px]"
                  onClick={() => onMove(t, moveTo)}
                  title={`Move to ${shortDay(moveTo)}`}
                >
                  → {shortDay(moveTo).split(",")[0]}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-3" aria-live="polite">
      <div>
        <h3 className="font-display font-semibold">{DAY_TITLE.format(date)}</h3>
        {!past && (
          <div className="mt-1.5 flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <span
                className={cn(
                  "font-medium",
                  level === "over" ? "text-destructive" : "text-muted-foreground"
                )}
              >
                {LEVEL_LABELS[level]}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {formatPoints(load.points)} / {capacity} pts
              </span>
            </div>
            <LoadBar points={load.points} capacity={capacity} level={level} />
          </div>
        )}
      </div>

      {target && (
        <p className="rounded-md bg-[color-mix(in_oklch,var(--destructive)_10%,transparent)] px-2 py-1.5 text-xs">
          Over capacity. {shortDay(target.day)} has room ({formatPoints(target.points)} pts) — use →
          to move a task there, or drag it.
        </p>
      )}

      {section("Due", due, "panel", target?.day)}
      {section("Overdue, counted today", carried, "carried", target?.day)}
      {section("In progress", ongoing, "ongoing")}

      {due.length === 0 && carried.length === 0 && ongoing.length === 0 && (
        <p className="text-sm text-muted-foreground">Nothing scheduled.</p>
      )}
    </section>
  );
}

function UnscheduledTray({
  tasks,
  selected,
  projectsById,
  onSchedule,
}: {
  tasks: CalendarTask[];
  selected: string;
  projectsById: Map<string, Project>;
  onSchedule: (task: CalendarTask, day: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? tasks : tasks.slice(0, 8);
  return (
    <section className="flex flex-col gap-2 rounded-xl border bg-card p-3">
      <h3 className="flex items-center gap-1.5 font-display font-semibold">
        <Inbox className="h-4 w-4 text-muted-foreground" /> Unscheduled
        <span className="text-sm font-normal text-muted-foreground">({tasks.length})</span>
      </h3>
      {tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">Every open task has a date.</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Drag onto a day, or add to {shortDay(selected)}.
          </p>
          <ul className="flex flex-col gap-1">
            {shown.map((t) => (
              <li key={t.id} className="flex items-center gap-1.5">
                <TaskChip
                  dragId={`tray:${t.id}`}
                  task={t}
                  project={projectsById.get(t.project_id)}
                  className="min-w-0 flex-1"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 shrink-0 px-2 text-[11px]"
                  onClick={() => onSchedule(t, selected)}
                  aria-label={`Schedule ${t.title} on ${shortDay(selected)}`}
                >
                  + Add
                </Button>
              </li>
            ))}
          </ul>
          {tasks.length > 8 && (
            <Button
              variant="ghost"
              size="sm"
              className="self-start"
              onClick={() => setShowAll((v) => !v)}
            >
              {showAll ? "Show fewer" : `Show all ${tasks.length}`}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
