import { supabase } from "@/supabase/client";
import { fetchAllPages } from "@/lib/fetch-all";
import type { Priority, RecurrenceType, Subtask, Tag, Task, TaskWithRelations } from "@/types";
import { hydrate, TASK_SELECT, type RawTask } from "@/services/task-rows";
import { listArchivedSharedTasks, listSharedBoardTasks } from "@/services/sharing";
import type { CalendarTask } from "@/features/calendar/workload";

/**
 * Everything on a board: the viewer's own tasks in the project, plus tasks
 * others shared with them that they placed here.
 */
export async function listBoardTasks(projectId: string): Promise<TaskWithRelations[]> {
  const [own, shared] = await Promise.all([listTasks(projectId), listSharedBoardTasks(projectId)]);
  return shared.length > 0 ? [...own, ...shared] : own;
}

/** The viewer's own tasks in a project (not ones shared with them). */
export async function listTasks(
  projectId: string,
  includeArchived = false
): Promise<TaskWithRelations[]> {
  // Paged: a board can hold more tasks than PostgREST returns in one
  // response, and the overflow was silently dropped. `position` repeats
  // across columns, so `id` breaks ties to keep pages stable.
  const rows = await fetchAllPages((from, to) => {
    let query = supabase.from("tasks").select(TASK_SELECT).eq("project_id", projectId);
    if (!includeArchived) query = query.eq("is_archived", false);
    return query
      .order("position", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);
  });
  return (rows as unknown as RawTask[]).map(hydrate);
}

export interface ArchivedTask {
  id: string;
  title: string;
  column_id: string;
  priority: Priority;
  completed_at: string | null;
  updated_at: string;
  /** Shared with the viewer: unarchiving restores their placement. */
  shared?: boolean;
}

export const ARCHIVED_PAGE_SIZE = 50;

/**
 * One page of a project's archived tasks, most recently archived (updated)
 * first. Archived tasks are never part of the board's main query; this is
 * only called when the Archived panel is opened.
 */
export async function listArchivedTasks(
  projectId: string,
  page: number,
  search = ""
): Promise<{ tasks: ArchivedTask[]; hasMore: boolean }> {
  const from = page * ARCHIVED_PAGE_SIZE;
  let query = supabase
    .from("tasks")
    .select("id, title, column_id, priority, completed_at, updated_at")
    .eq("project_id", projectId)
    .eq("is_archived", true);
  const term = search.trim();
  // Escape LIKE wildcards so a search for "50%" matches literally.
  if (term) query = query.ilike("title", `%${term.replace(/[\\%_]/g, "\\$&")}%`);
  // Fetch one extra row to know whether another page exists.
  const { data, error } = await query
    .order("updated_at", { ascending: false })
    .order("id", { ascending: true })
    .range(from, from + ARCHIVED_PAGE_SIZE);
  if (error) throw error;
  const rows = (data ?? []) as ArchivedTask[];
  const tasks = rows.slice(0, ARCHIVED_PAGE_SIZE);
  // Archived shared tasks are few; they lead the first page.
  const shared = page === 0 ? await listArchivedSharedTasks(projectId, term) : [];
  return { tasks: [...shared, ...tasks], hasMore: rows.length > ARCHIVED_PAGE_SIZE };
}

export interface CreateTaskInput {
  projectId: string;
  columnId: string;
  title: string;
  description?: string;
  position: number;
  priority?: Priority;
  startDate?: string | null;
  dueDate?: string | null;
  recurrenceType?: RecurrenceType;
  recurrenceCron?: string | null;
  tagIds?: string[];
  /** Subtask titles, in order. */
  subtasks?: string[];
}

/**
 * Inserts a task, then its tags and subtasks in parallel, and returns the
 * full row assembled from what those inserts return -- no re-fetch.
 * user_id comes from the database's auth.uid() default.
 */
export async function createTask(input: CreateTaskInput): Promise<TaskWithRelations> {
  const { data, error } = await supabase
    .from("tasks")
    .insert({
      project_id: input.projectId,
      column_id: input.columnId,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      position: input.position,
      priority: input.priority ?? "medium",
      start_date: input.startDate ?? null,
      due_date: input.dueDate ?? null,
      recurrence_type: input.recurrenceType ?? "none",
      recurrence_cron: input.recurrenceCron ?? null,
    })
    .select(TASK_SELECT)
    .single();
  if (error) throw error;
  const task = hydrate(data as unknown as RawTask);

  const [tags, subtasks] = await Promise.all([
    addTaskTags(task.id, input.tagIds ?? []),
    insertSubtasks(
      task.id,
      (input.subtasks ?? []).map((title, position) => ({ title: title.trim(), position }))
    ),
  ]);
  return { ...task, tags, subtasks };
}

async function insertSubtasks(
  taskId: string,
  rows: { title: string; position: number; is_completed?: boolean }[]
): Promise<Subtask[]> {
  if (rows.length === 0) return [];
  const { data, error } = await supabase
    .from("subtasks")
    .insert(rows.map((row) => ({ ...row, task_id: taskId })))
    .select();
  if (error) throw error;
  return [...data].sort((a, b) => a.position - b.position);
}

async function addTaskTags(taskId: string, tagIds: string[]): Promise<Tag[]> {
  if (tagIds.length === 0) return [];
  const { data, error } = await supabase
    .from("task_tags")
    .insert(tagIds.map((tagId) => ({ task_id: taskId, tag_id: tagId })))
    .select("tags(*)");
  if (error) throw error;
  return (data as unknown as { tags: Tag | null }[])
    .map((row) => row.tags)
    .filter((t): t is Tag => t !== null);
}

async function removeTaskTags(taskId: string, tagIds: string[]): Promise<void> {
  if (tagIds.length === 0) return;
  const { error } = await supabase
    .from("task_tags")
    .delete()
    .eq("task_id", taskId)
    .in("tag_id", tagIds);
  if (error) throw error;
}

/**
 * Applies a tag change as a diff: only added links are inserted and only
 * removed ones deleted (in parallel), so an unchanged tag set costs nothing
 * and a failed insert can't leave the task with all its tags stripped.
 */
export async function updateTaskTags(
  taskId: string,
  change: { add: string[]; remove: string[] }
): Promise<void> {
  await Promise.all([addTaskTags(taskId, change.add), removeTaskTags(taskId, change.remove)]);
}

export interface UpdateTaskInput {
  title?: string;
  description?: string | null;
  priority?: Priority;
  start_date?: string | null;
  due_date?: string | null;
  completed_at?: string | null;
  column_id?: string;
  position?: number;
  is_archived?: boolean;
  recurrence_type?: RecurrenceType;
  recurrence_cron?: string | null;
}

export async function updateTask(taskId: string, updates: UpdateTaskInput): Promise<Task> {
  const { data, error } = await supabase
    .from("tasks")
    .update(updates)
    .eq("id", taskId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function reorderTasks(
  updates: { id: string; position: number; column_id?: string }[]
): Promise<void> {
  if (updates.length === 0) return;
  // Single round trip via RPC instead of one UPDATE request per row.
  const { error } = await supabase.rpc("reorder_tasks", { updates });
  if (error) throw error;
}

export async function deleteTask(taskId: string): Promise<void> {
  const { error } = await supabase.from("tasks").delete().eq("id", taskId);
  if (error) throw error;
}

/**
 * Copies a task with its subtasks and tags in one transaction (the
 * duplicate_task RPC), right after the original. The make-room trigger
 * shifts the tasks below, so callers re-fetch the board.
 */
export async function duplicateTask(taskId: string): Promise<void> {
  const { error } = await supabase.rpc("duplicate_task", { p_task_id: taskId });
  if (error) throw error;
}

export interface ProjectTaskStats {
  project_id: string;
  task_count: number;
  completed_count: number;
  overdue_count: number;
}

/**
 * Active-task counts per project, aggregated in the database: one row per
 * project instead of one per task. `today` is the viewer's local calendar
 * day (YYYY-MM-DD), so "overdue" matches what the board shows.
 */
export async function listProjectTaskStats(today: string): Promise<ProjectTaskStats[]> {
  const { data, error } = await supabase.rpc("project_task_stats", { p_today: today });
  if (error) throw error;
  return data ?? [];
}

const CALENDAR_SELECT =
  "id, project_id, title, priority, start_date, due_date, completed_at, recurrence_type";

/**
 * The viewer's own unarchived tasks across all projects, with just the
 * fields the calendar needs. Tasks shared with the viewer are left out:
 * their dates belong to (and are moved by) their creator.
 */
export async function listCalendarTasks(userId: string): Promise<CalendarTask[]> {
  return fetchAllPages((from, to) =>
    supabase
      .from("tasks")
      .select(CALENDAR_SELECT)
      .eq("user_id", userId)
      .eq("is_archived", false)
      .order("id", { ascending: true })
      .range(from, to)
  ) as Promise<CalendarTask[]>;
}
