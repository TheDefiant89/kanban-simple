import type { Task, TaskSharePlacement, TaskWithRelations } from "@/types";
import type { UpdateTaskInput } from "@/services/tasks";

export type PlacementUpdate = Partial<
  Pick<TaskSharePlacement, "column_id" | "position" | "is_archived">
>;

/** A task the viewer sees because someone else shared it with them. */
export function isSharedWithMe(task: Pick<TaskWithRelations, "sharedBy">): boolean {
  return !!task.sharedBy;
}

/** A task the viewer created and has shared with at least one person. */
export function isSharedByMe(task: Pick<TaskWithRelations, "sharedWithCount">): boolean {
  return (task.sharedWithCount ?? 0) > 0;
}

/**
 * The recipient's view of a shared task: the shared content, with the
 * recipient's own placement on top. The creator's note link is dropped (the
 * recipient can't open the creator's notes), as are the subtasks' links.
 */
export function withPlacement(
  task: TaskWithRelations,
  placement: Pick<TaskSharePlacement, "project_id" | "column_id" | "position" | "is_archived">
): TaskWithRelations {
  return {
    ...task,
    project_id: placement.project_id ?? task.project_id,
    column_id: placement.column_id ?? task.column_id,
    position: placement.position,
    is_archived: placement.is_archived,
    note_id: null,
    subtasks: task.subtasks.map((s) => (s.note_id ? { ...s, note_id: null } : s)),
    sharedBy: task.user_id,
    sharedWithCount: undefined,
  };
}

/**
 * Splits an edit to a task shared with the viewer: content goes to the
 * shared task row, placement changes to the viewer's placement. Fields only
 * the creator may change (recurrence) are dropped, and placement fields are
 * only kept when they actually change.
 */
export function splitSharedUpdate(
  task: TaskWithRelations,
  updates: UpdateTaskInput
): { content: UpdateTaskInput; placement: PlacementUpdate } {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { column_id, position, is_archived, recurrence_type, recurrence_cron, ...content } =
    updates;
  const placement: PlacementUpdate = {};
  if (column_id !== undefined && column_id !== task.column_id) placement.column_id = column_id;
  if (position !== undefined && position !== task.position) placement.position = position;
  if (is_archived !== undefined && is_archived !== task.is_archived)
    placement.is_archived = is_archived;
  return { content, placement };
}

/**
 * A saved task row as the viewer should see it. For a task shared with
 * them, the row's placement fields are the creator's, so the viewer's own
 * (from `before`, or the placement just saved) are kept instead.
 */
export function viewOfSavedRow(
  before: TaskWithRelations,
  row: Task,
  placement?: PlacementUpdate
): Task {
  if (!isSharedWithMe(before)) return row;
  return {
    ...row,
    project_id: before.project_id,
    column_id: placement?.column_id ?? before.column_id,
    position: placement?.position ?? before.position,
    is_archived: placement?.is_archived ?? before.is_archived,
    note_id: null,
  };
}
