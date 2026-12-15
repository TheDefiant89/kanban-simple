import { useDraggable, useDroppable } from "@dnd-kit/core";
import { AlertTriangle, Repeat } from "lucide-react";
import { Link } from "react-router-dom";
import { taskHref } from "@/features/notes/note-utils";
import { isOverdue } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { PRIORITY_COLORS, PRIORITY_LABELS, type Project } from "@/types";
import { type CalendarTask, type LoadLevel } from "./workload";
import { LEVEL_STYLES } from "./levels";

/** The bar along the bottom of a day: load as a share of capacity. */
export function LoadBar({
  points,
  capacity,
  level,
  className,
}: {
  points: number;
  capacity: number;
  level: LoadLevel;
  className?: string;
}) {
  const pct = Math.min(100, (points / Math.max(capacity, 1)) * 100);
  return (
    <div className={cn("h-1 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div
        className="h-full rounded-full transition-[width]"
        style={{ width: `${pct}%`, background: LEVEL_STYLES[level].bar }}
      />
    </div>
  );
}

export function DayDropZone({
  day,
  className,
  style,
  children,
  onSelect,
  label,
}: {
  day: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
  onSelect: () => void;
  label: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${day}`, data: { day } });
  return (
    <div
      ref={setNodeRef}
      role="gridcell"
      aria-label={label}
      onClick={onSelect}
      className={cn(
        "relative flex min-w-0 cursor-pointer flex-col transition-shadow",
        isOver && "ring-2 ring-inset ring-[var(--accent-solid)]",
        className
      )}
      style={style}
    >
      {children}
    </div>
  );
}

interface ChipProps {
  task: CalendarTask;
  project: Project | undefined;
  /** Unique per place the task is drawn (grid, day panel, tray). */
  dragId: string;
  compact?: boolean;
  className?: string;
}

/** A task, draggable onto another day; clicking opens it on its board. */
export function TaskChip({ task, project, dragId, compact, className }: ChipProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: dragId,
    data: { task },
    disabled: !!task.completed_at,
  });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={(e) => e.stopPropagation()}
      className={cn("touch-manipulation", isDragging && "opacity-40", className)}
    >
      <ChipBody task={task} project={project} compact={compact} />
    </div>
  );
}

export function ChipBody({
  task,
  project,
  compact,
  overlay,
}: {
  task: CalendarTask;
  project: Project | undefined;
  compact?: boolean;
  overlay?: boolean;
}) {
  const overdue = isOverdue(task.due_date ?? task.start_date, task.completed_at);
  const content = (
    <>
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: PRIORITY_COLORS[task.priority] }}
        aria-label={`${PRIORITY_LABELS[task.priority]} priority`}
      />
      <span className="min-w-0 flex-1 truncate">{task.title}</span>
      {task.recurrence_type !== "none" && !compact && (
        <Repeat className="h-3 w-3 shrink-0 text-muted-foreground" aria-label="Repeats" />
      )}
      {overdue && !compact && (
        <AlertTriangle className="h-3 w-3 shrink-0 text-destructive" aria-label="Overdue" />
      )}
    </>
  );
  const classes = cn(
    "flex w-full min-w-0 items-center gap-1.5 rounded-[6px] border border-l-[3px] bg-card text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
    compact ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-1 text-xs",
    task.completed_at && "text-muted-foreground line-through opacity-60",
    overdue && "text-destructive",
    overlay ? "cursor-grabbing shadow-lg" : "cursor-grab hover:bg-muted"
  );
  const style = { borderLeftColor: project?.color ?? "var(--border)" };
  if (overlay || !project) {
    return (
      <div className={classes} style={style}>
        {content}
      </div>
    );
  }
  return (
    <Link
      to={taskHref(project.slug, task.id)}
      className={classes}
      style={style}
      title={`${task.title} · ${project.name}`}
      draggable={false}
    >
      {content}
    </Link>
  );
}
