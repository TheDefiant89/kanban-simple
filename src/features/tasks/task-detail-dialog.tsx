import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  Archive,
  ArchiveRestore,
  Copy,
  Loader2,
  LogOut,
  Share2,
  Trash2,
  Users,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SubtaskList, type SubtaskItem } from "@/features/tasks/subtask-list";
import { LinkedNote } from "@/features/notes/linked-note";
import { useNotesStore } from "@/store/notes-store";
import { TagSelector } from "@/features/tasks/tag-selector";
import { taskFormSchema, type TaskFormInput } from "@/features/tasks/schemas";
import { useTaskCache, type TaskMutations } from "@/features/board/use-board";
import { nextPosition } from "@/features/board/quick-add";
import { useTagMutations, useTags } from "@/features/board/use-tags";
import { createSubtask, deleteSubtask, updateSubtask } from "@/services/subtasks";
import { errorMessage } from "@/lib/utils";
import { ShareTaskDialog } from "@/features/sharing/share-task-dialog";
import { isSharedByMe, isSharedWithMe } from "@/features/sharing/shared-task";
import { useSenderLabel } from "@/features/sharing/use-sharing";
import { formatDate } from "@/lib/dates";
import { WEEKDAY_NAMES, weekdayFromCron, weeklyCron } from "@/lib/cron";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  RECURRENCE_TYPES,
  type ColumnWithTasks,
  type TaskWithRelations,
} from "@/types";

interface TaskDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task: TaskWithRelations | null;
  projectId: string;
  columns: ColumnWithTasks[];
  /**
   * The board's task mutations, shared rather than re-created here so both
   * use one set of mutation observers (and one quick-add pending counter).
   */
  taskMutations: TaskMutations;
  defaultColumnId?: string;
  /** Pre-fills the title when creating (e.g. from the board's quick-add). */
  defaultTitle?: string;
}

const RECURRENCE_LABELS: Record<string, string> = {
  none: "Does not repeat",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  custom: "Custom (cron)",
};

/** The recurrence_cron to save for the form's recurrence settings. */
function recurrenceCronFor(values: TaskFormInput): string | null {
  if (values.recurrenceType === "custom") return values.recurrenceCron || null;
  if (values.recurrenceType === "weekly" && values.recurrenceWeekday !== "") {
    return weeklyCron(Number(values.recurrenceWeekday));
  }
  return null;
}

function toDateInputValue(value: string | null): string {
  if (!value) return "";
  return value.slice(0, 10);
}

export function TaskDetailDialog({
  open,
  onOpenChange,
  task,
  projectId,
  columns,
  taskMutations,
  defaultColumnId,
  defaultTitle,
}: TaskDetailDialogProps) {
  const isEdit = !!task;
  const taskCache = useTaskCache(projectId);
  const { data: allTags = [] } = useTags();
  const tagMutations = useTagMutations();
  const openNoteInPanel = useNotesStore((s) => s.openNote);
  // The dialog is modal, so it gets out of the way of the notes panel.
  const handleOpenNote = (noteId: string) => {
    onOpenChange(false);
    openNoteInPanel(noteId);
  };

  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [subtasks, setSubtasks] = useState<SubtaskItem[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Shared with the viewer by someone else / created by the viewer and shared.
  const sharedWithMe = !!task && isSharedWithMe(task);
  const sharedByMe = !!task && isSharedByMe(task);
  const senderLabel = useSenderLabel(task?.sharedBy);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<TaskFormInput>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: {
      title: "",
      description: "",
      columnId: defaultColumnId ?? columns[0]?.id ?? "",
      priority: "medium",
      startDate: "",
      dueDate: "",
      completedDate: "",
      recurrenceType: "none",
      recurrenceCron: "",
      recurrenceWeekday: "",
    },
  });

  // Read via a ref rather than a dependency so this effect only reruns when
  // the dialog opens or the task being edited actually changes — not on
  // every Board re-render. `columns` is rebuilt as a new array on every
  // Board render (see useBoardData), so including it here made the effect
  // refire whenever anything (e.g. a subtask mutation's invalidateTasks())
  // caused Board to re-render while the dialog was open, resetting the
  // locally-tracked `subtasks` state back to the stale `task` snapshot.
  const columnsRef = useRef(columns);
  columnsRef.current = columns;

  useEffect(() => {
    if (!open) return;
    if (task) {
      reset({
        title: task.title,
        description: task.description ?? "",
        columnId: task.column_id,
        priority: task.priority,
        startDate: toDateInputValue(task.start_date),
        dueDate: toDateInputValue(task.due_date),
        // completed_at is a full timestamp; read it as a local calendar day so
        // it round-trips with the local-midnight value written on save
        // (below) instead of drifting a day via the raw UTC string.
        completedDate: formatDate(task.completed_at, "yyyy-MM-dd"),
        recurrenceType: task.recurrence_type,
        // A weekly task's day is stored as a cron; only a custom task
        // shows the raw expression.
        recurrenceCron: task.recurrence_type === "custom" ? (task.recurrence_cron ?? "") : "",
        recurrenceWeekday:
          task.recurrence_type === "weekly"
            ? (String(
                weekdayFromCron(task.recurrence_cron) ?? ""
              ) as TaskFormInput["recurrenceWeekday"])
            : "",
      });
      setSelectedTagIds(task.tags.map((t) => t.id));
      setSubtasks(task.subtasks);
    } else {
      reset({
        title: defaultTitle ?? "",
        description: "",
        columnId: defaultColumnId ?? columnsRef.current[0]?.id ?? "",
        priority: "medium",
        startDate: "",
        dueDate: "",
        completedDate: "",
        recurrenceType: "none",
        recurrenceCron: "",
        recurrenceWeekday: "",
      });
      setSelectedTagIds([]);
      setSubtasks([]);
    }
    setConfirmDelete(false);
    setShareOpen(false);
  }, [open, task, defaultColumnId, defaultTitle, reset]);

  const recurrenceType = watch("recurrenceType");
  const completedDate = watch("completedDate");

  // Subtask edits in an existing task save immediately and patch the board
  // cache with the result; nothing else changes, so no re-fetch.
  const handleAddSubtask = async (title: string) => {
    if (isEdit && task) {
      try {
        const created = await createSubtask({ taskId: task.id, title, position: subtasks.length });
        setSubtasks((prev) => [
          ...prev,
          {
            id: created.id,
            title: created.title,
            is_completed: created.is_completed,
            note_id: created.note_id,
          },
        ]);
        taskCache.patchTask(task.id, (t) => ({ ...t, subtasks: [...t.subtasks, created] }));
      } catch (error) {
        toast.error(errorMessage(error, "Failed to add subtask"));
      }
    } else {
      setSubtasks((prev) => [...prev, { id: crypto.randomUUID(), title, is_completed: false }]);
    }
  };

  const handleToggleSubtask = async (id: string, completed: boolean) => {
    setSubtasks((prev) => prev.map((s) => (s.id === id ? { ...s, is_completed: completed } : s)));
    if (isEdit && task) {
      try {
        const updated = await updateSubtask(id, { is_completed: completed });
        taskCache.patchTask(task.id, (t) => ({
          ...t,
          subtasks: t.subtasks.map((s) => (s.id === id ? updated : s)),
        }));
      } catch (error) {
        setSubtasks((prev) =>
          prev.map((s) => (s.id === id ? { ...s, is_completed: !completed } : s))
        );
        toast.error(errorMessage(error, "Failed to update subtask"));
      }
    }
  };

  const handleDeleteSubtask = async (id: string) => {
    const previous = subtasks;
    setSubtasks((prev) => prev.filter((s) => s.id !== id));
    if (isEdit && task) {
      try {
        await deleteSubtask(id);
        taskCache.patchTask(task.id, (t) => ({
          ...t,
          subtasks: t.subtasks.filter((s) => s.id !== id),
        }));
      } catch (error) {
        setSubtasks(previous);
        toast.error(errorMessage(error, "Failed to delete subtask"));
      }
    }
  };

  const handleCreateTag = async (input: { name: string; color: string }) => {
    return tagMutations.create.mutateAsync(input);
  };

  const onSubmit = async (values: TaskFormInput) => {
    setSubmitting(true);
    try {
      const completedAt = values.completedDate
        ? new Date(`${values.completedDate}T00:00:00`).toISOString()
        : null;

      if (isEdit && task) {
        await taskMutations.update.mutateAsync({
          task,
          tagIds: selectedTagIds,
          updates: {
            title: values.title,
            description: values.description || null,
            column_id: values.columnId,
            priority: values.priority,
            start_date: values.startDate || null,
            due_date: values.dueDate || null,
            completed_at: completedAt,
            recurrence_type: values.recurrenceType,
            recurrence_cron: recurrenceCronFor(values),
          },
        });
      } else {
        const targetColumn = columns.find((c) => c.id === values.columnId);
        await taskMutations.create.mutateAsync({
          projectId,
          columnId: values.columnId,
          title: values.title,
          description: values.description,
          // After the last task rather than at `tasks.length`: positions can
          // repeat or have gaps (e.g. recurring copies), so a count can land
          // in the middle of the column.
          position: nextPosition(targetColumn?.tasks ?? [], values.columnId),
          priority: values.priority,
          startDate: values.startDate || null,
          dueDate: values.dueDate || null,
          recurrenceType: values.recurrenceType,
          recurrenceCron: recurrenceCronFor(values),
          tagIds: selectedTagIds,
          subtasks: subtasks.map((subtask) => subtask.title),
        });
      }
      onOpenChange(false);
    } catch {
      // The mutation has already shown the error; keep the dialog open so
      // nothing typed is lost.
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{isEdit ? "Edit task" : "New task"}</DialogTitle>
          </DialogHeader>

          {(sharedWithMe || sharedByMe) && (
            <div className="flex items-start gap-2 rounded-lg border border-[color-mix(in_oklch,var(--accent-solid)_35%,transparent)] bg-[color-mix(in_oklch,var(--accent-solid)_9%,transparent)] px-3 py-2 text-xs">
              <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-solid)]" />
              <p className="text-muted-foreground">
                {sharedWithMe ? (
                  <>
                    <span className="font-medium text-foreground">
                      Shared with you by {senderLabel}.
                    </span>{" "}
                    Edits are shared with them. The column, tags and archiving are just yours.
                  </>
                ) : (
                  <>
                    <span className="font-medium text-foreground">
                      Shared with {task!.sharedWithCount}{" "}
                      {task!.sharedWithCount === 1 ? "person" : "people"}.
                    </span>{" "}
                    They see your edits and can edit it too. Tags, column and archiving stay
                    personal.
                  </>
                )}
              </p>
            </div>
          )}

          <form className="flex flex-col gap-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="task-title">Title</Label>
              <Input id="task-title" autoFocus placeholder="Task title" {...register("title")} />
              {errors.title && <p className="text-xs text-destructive">{errors.title.message}</p>}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="task-description">Description</Label>
              <Textarea
                id="task-description"
                rows={3}
                placeholder="Add more details…"
                {...register("description")}
              />
            </div>

            {task?.note_id && <LinkedNote noteId={task.note_id} onOpenNote={handleOpenNote} />}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <Label>Column</Label>
                <Select value={watch("columnId")} onValueChange={(v) => setValue("columnId", v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {columns.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label>Priority</Label>
                <Select
                  value={watch("priority")}
                  onValueChange={(v) => setValue("priority", v as TaskFormInput["priority"])}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRIORITIES.map((p) => (
                      <SelectItem key={p} value={p}>
                        {PRIORITY_LABELS[p]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="col-span-2 flex flex-col gap-1.5 sm:col-span-1">
                <Label>Recurrence</Label>
                <Select
                  disabled={sharedWithMe || sharedByMe}
                  value={watch("recurrenceType")}
                  onValueChange={(v) =>
                    setValue("recurrenceType", v as TaskFormInput["recurrenceType"])
                  }
                >
                  <SelectTrigger
                    title={sharedWithMe || sharedByMe ? "Shared tasks can't repeat" : undefined}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RECURRENCE_TYPES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {RECURRENCE_LABELS[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {recurrenceType === "weekly" && (
              <div className="flex flex-col gap-1.5">
                <Label>Repeat on</Label>
                <Select
                  disabled={sharedWithMe || sharedByMe}
                  value={watch("recurrenceWeekday") || "any"}
                  onValueChange={(v) =>
                    setValue(
                      "recurrenceWeekday",
                      (v === "any" ? "" : v) as TaskFormInput["recurrenceWeekday"]
                    )
                  }
                >
                  <SelectTrigger aria-label="Repeat on">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">Every 7 days</SelectItem>
                    {WEEKDAY_NAMES.map((name, i) => (
                      <SelectItem key={name} value={String(i)}>
                        Every {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  When completed, the next occurrence is due on the chosen day.
                </p>
              </div>
            )}

            {recurrenceType === "custom" && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="recurrence-cron">Cron expression</Label>
                <Input
                  id="recurrence-cron"
                  placeholder="0 0 1 */3 *"
                  {...register("recurrenceCron")}
                />
                <p className="text-xs text-muted-foreground">
                  Standard 5-field cron (min hour day-of-month month day-of-week). The next
                  occurrence lands on the next matching date; the minute and hour are ignored.
                  Example: <code>0 0 1 */3 *</code> = the 1st of every 3rd month.
                </p>
                {errors.recurrenceCron && (
                  <p className="text-xs text-destructive">{errors.recurrenceCron.message}</p>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="start-date">Start date</Label>
                <DateInput id="start-date" {...register("startDate")} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="due-date">Due date</Label>
                <DateInput id="due-date" {...register("dueDate")} />
                {errors.dueDate && (
                  <p className="text-xs text-destructive">{errors.dueDate.message}</p>
                )}
              </div>
              <div className="col-span-2 flex flex-col gap-1.5 sm:col-span-1">
                <Label htmlFor="completed-date">Completed</Label>
                <div className="flex items-center gap-2">
                  <Checkbox
                    checked={!!completedDate}
                    onCheckedChange={(checked) =>
                      setValue(
                        "completedDate",
                        checked ? formatDate(new Date().toISOString(), "yyyy-MM-dd") : ""
                      )
                    }
                  />
                  <DateInput
                    id="completed-date"
                    className="min-w-0 flex-1"
                    {...register("completedDate")}
                  />
                </div>
              </div>
            </div>

            <TagSelector
              tags={allTags}
              selectedIds={selectedTagIds}
              onToggle={(id) =>
                setSelectedTagIds((prev) =>
                  prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]
                )
              }
              onCreate={handleCreateTag}
            />

            <SubtaskList
              subtasks={subtasks}
              onAdd={handleAddSubtask}
              onToggle={handleToggleSubtask}
              onDelete={handleDeleteSubtask}
              onOpenNote={handleOpenNote}
            />

            <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {isEdit && (
                  <>
                    {!sharedWithMe && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={task!.recurrence_type !== "none"}
                        title={
                          task!.recurrence_type !== "none"
                            ? "Repeating tasks can't be shared"
                            : "Share this task with other people"
                        }
                        onClick={() => setShareOpen(true)}
                      >
                        <Share2 className="h-3.5 w-3.5" /> Share
                      </Button>
                    )}
                    {!sharedWithMe && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          taskMutations.duplicate.mutate(task!.id, {
                            onSuccess: () => onOpenChange(false),
                          })
                        }
                      >
                        <Copy className="h-3.5 w-3.5" /> Duplicate
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        taskMutations.update.mutate(
                          { task: task!, updates: { is_archived: !task!.is_archived } },
                          { onSuccess: () => onOpenChange(false) }
                        )
                      }
                    >
                      {task!.is_archived ? (
                        <>
                          <ArchiveRestore className="h-3.5 w-3.5" /> Unarchive
                        </>
                      ) : (
                        <>
                          <Archive className="h-3.5 w-3.5" /> Archive
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setConfirmDelete(true)}
                    >
                      {sharedWithMe ? (
                        <>
                          <LogOut className="h-3.5 w-3.5" /> Remove
                        </>
                      ) : (
                        <>
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </>
                      )}
                    </Button>
                  </>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {isEdit ? "Save changes" : "Create task"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {sharedWithMe ? "Remove this task from your board?" : "Delete this task?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {sharedWithMe
                ? `${senderLabel} keeps it; it's just no longer shared with you. They can share it again.`
                : sharedByMe
                  ? "This permanently deletes the task and its subtasks for you and everyone it's shared with. This action cannot be undone."
                  : "This permanently deletes the task and its subtasks. This action cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                // Optimistic: the card disappears now; a failure restores it.
                if (task) {
                  if (sharedWithMe) taskMutations.leave.mutate(task.id);
                  else taskMutations.remove.mutate(task.id);
                }
                setConfirmDelete(false);
                onOpenChange(false);
              }}
            >
              {sharedWithMe ? "Remove" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {task && !sharedWithMe && (
        <ShareTaskDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          taskId={task.id}
          taskTitle={task.title}
        />
      )}
    </>
  );
}
