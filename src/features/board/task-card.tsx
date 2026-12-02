import { memo } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CalendarClock, CheckSquare, NotebookPen, Repeat, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { formatDate, isOverdue } from "@/lib/dates";
import { isTempTask } from "@/features/board/quick-add";
import { cn } from "@/lib/utils";
import { useNotesStore } from "@/store/notes-store";
import { PRIORITY_COLORS, type TaskWithRelations } from "@/types";
import { isSharedByMe, isSharedWithMe } from "@/features/sharing/shared-task";
import { useSenderLabel } from "@/features/sharing/use-sharing";

interface TaskCardProps {
  task: TaskWithRelations;
  onOpen: (task: TaskWithRelations) => void;
  onToggleComplete: (task: TaskWithRelations, completed: boolean) => void;
  dragging?: boolean;
}

// Memoised: the board re-renders on every filter keystroke and drag-over
// event, but with stable callbacks and task identities only cards whose
// task actually changed re-render.
export const TaskCard = memo(function TaskCard({
  task,
  onOpen,
  onToggleComplete,
  dragging,
}: TaskCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { type: "task", task },
    // Quick-add placeholders can't be moved until their row exists.
    disabled: isTempTask(task),
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    borderLeftColor: PRIORITY_COLORS[task.priority],
  };

  const overdue = isOverdue(task.due_date, task.completed_at);
  const completedSubtasks = task.subtasks.filter((s) => s.is_completed).length;

  return (
    <Card
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(task)}
      className={cn(
        "animate-pop cursor-pointer select-none [-webkit-touch-callout:none] gap-0 rounded-[11px] border-l-[3px] p-3 shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md",
        (isDragging || dragging) && "opacity-50",
        task.completed_at && "opacity-60"
      )}
    >
      <div className="flex items-start gap-2">
        <Checkbox
          checked={!!task.completed_at}
          onClick={(e) => e.stopPropagation()}
          onCheckedChange={(checked) => onToggleComplete(task, checked === true)}
          className="mt-0.5"
        />
        {/* Real button so keyboard users can open the task: Enter/Space on
            the card itself are claimed by dnd-kit's KeyboardSensor for
            dragging, which made the details dialog mouse-only. Keydown is
            stopped from bubbling so activating it doesn't start a drag. */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpen(task);
          }}
          onKeyDown={(e) => e.stopPropagation()}
          className={cn(
            "min-w-0 flex-1 cursor-pointer text-left text-sm font-medium leading-snug",
            task.completed_at && "line-through text-muted-foreground"
          )}
        >
          {task.title}
        </button>
        {task.recurrence_type !== "none" && (
          <Repeat className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        )}
        {(isSharedByMe(task) || isSharedWithMe(task)) && <SharedIcon task={task} />}
        {task.note_id && <OpenNoteButton noteId={task.note_id} />}
      </div>

      {task.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {task.tags.map((tag) => (
            <span
              key={tag.id}
              className="rounded-full border px-2 py-0.5 text-[10.5px] font-semibold"
              style={{
                backgroundColor: `${tag.color}2e`,
                color: tag.color,
                borderColor: `${tag.color}52`,
              }}
            >
              {tag.name}
            </span>
          ))}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <PriorityBadge priority={task.priority} />
        {task.due_date && (
          <span className={cn("inline-flex items-center gap-1", overdue && "text-destructive")}>
            <CalendarClock className="h-3 w-3" /> {formatDate(task.due_date, "MMM d")}
          </span>
        )}
        {task.subtasks.length > 0 && (
          <span className="inline-flex items-center gap-1">
            <CheckSquare className="h-3 w-3" />
            {completedSubtasks}/{task.subtasks.length}
          </span>
        )}
      </div>
    </Card>
  );
});

/** Opens the note a task was made from in the notes panel. */
function OpenNoteButton({ noteId }: { noteId: string }) {
  const openNote = useNotesStore((s) => s.openNote);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openNote(noteId);
      }}
      onKeyDown={(e) => e.stopPropagation()}
      className="-m-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--accent-solid)] hover:bg-[color-mix(in_oklch,var(--accent-solid)_14%,transparent)]"
      aria-label="Open linked note"
      title="Open linked note"
    >
      <NotebookPen className="h-3.5 w-3.5" />
    </button>
  );
}

/** Marks a shared task: who it's shared with, or who shared it. */
function SharedIcon({ task }: { task: TaskWithRelations }) {
  const sender = useSenderLabel(task.sharedBy);
  const count = task.sharedWithCount ?? 0;
  const label = task.sharedBy
    ? `Shared with you by ${sender}`
    : `Shared with ${count} ${count === 1 ? "person" : "people"}`;
  return (
    <span
      className="mt-0.5 shrink-0 text-[var(--accent-solid)]"
      title={label}
      aria-label={label}
      role="img"
    >
      <Users className="h-3.5 w-3.5" />
    </span>
  );
}
