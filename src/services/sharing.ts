import { supabase } from "@/supabase/client";
import { fetchAllPages } from "@/lib/fetch-all";
import type { Priority, TaskShare, TaskSharePlacement, TaskWithRelations } from "@/types";
import { hydrate, TASK_SELECT, type RawTask } from "@/services/task-rows";
import { withPlacement, type PlacementUpdate } from "@/features/sharing/shared-task";

// Placements embed their task through the FK name, for the same reason
// TASK_SELECT names task_shares' (see task-rows.ts).
const PLACEMENT_TASK = "task:tasks!task_share_placements_task_id_fkey";

// ---------------------------------------------------------------------------
// Creator side
// ---------------------------------------------------------------------------

/**
 * Shares a task with an email address. Succeeds the same way whether or not
 * the address has an account (so it can't be used to find out); an address
 * without one gets the task when someone signs up with it and confirms it.
 */
export async function shareTask(taskId: string, email: string): Promise<void> {
  const { error } = await supabase.rpc("share_task", { p_task_id: taskId, p_email: email });
  if (error) throw error;
}

export type TaskShareEntry = Pick<TaskShare, "id" | "recipient_email" | "created_at">;

/** Who a task is shared with, oldest first. Only the creator gets rows. */
export async function listTaskShares(taskId: string): Promise<TaskShareEntry[]> {
  const { data, error } = await supabase
    .from("task_shares")
    .select("id, recipient_email, created_at")
    .eq("task_id", taskId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

/** Stops sharing: the recipient loses the task immediately. */
export async function unshareTask(shareId: string): Promise<void> {
  const { error } = await supabase.from("task_shares").delete().eq("id", shareId);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Recipient side
// ---------------------------------------------------------------------------

type RawPlacement = Pick<
  TaskSharePlacement,
  "share_id" | "project_id" | "column_id" | "position" | "is_archived"
> & { task: RawTask | null };

/** Shared tasks the viewer placed on one of their boards (active only). */
export async function listSharedBoardTasks(projectId: string): Promise<TaskWithRelations[]> {
  const rows = await fetchAllPages<RawPlacement>(
    (from, to) =>
      supabase
        .from("task_share_placements")
        .select(
          `share_id, project_id, column_id, position, is_archived, ${PLACEMENT_TASK}(${TASK_SELECT})`
        )
        .eq("project_id", projectId)
        .eq("is_archived", false)
        .order("share_id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: RawPlacement[] | null; error: unknown }>
  );
  return rows
    .filter((row): row is RawPlacement & { task: RawTask } => row.task !== null)
    .map((row) => withPlacement(hydrate(row.task), row));
}

export interface InboxItem {
  shareId: string;
  receivedAt: string;
  task: {
    id: string;
    user_id: string;
    title: string;
    description: string | null;
    priority: Priority;
    due_date: string | null;
    completed_at: string | null;
    subtaskCount: number;
    subtaskDone: number;
  };
}

type RawInboxRow = {
  share_id: string;
  created_at: string;
  task:
    | (Omit<InboxItem["task"], "subtaskCount" | "subtaskDone"> & {
        subtasks: { is_completed: boolean }[];
      })
    | null;
};

/**
 * The viewer's inbox: tasks shared with them that aren't on a board yet
 * (new shares, and ones whose column or project they deleted). Newest first.
 */
export async function listSharedInbox(): Promise<InboxItem[]> {
  const { data, error } = await supabase
    .from("task_share_placements")
    .select(
      `share_id, created_at, ${PLACEMENT_TASK}(id, user_id, title, description, priority, due_date, completed_at, subtasks(is_completed))`
    )
    .is("column_id", null)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return ((data ?? []) as unknown as RawInboxRow[])
    .filter((row) => row.task !== null)
    .map(({ share_id, created_at, task }) => {
      const { subtasks, ...rest } = task!;
      return {
        shareId: share_id,
        receivedAt: created_at,
        task: {
          ...rest,
          subtaskCount: subtasks.length,
          subtaskDone: subtasks.filter((s) => s.is_completed).length,
        },
      };
    });
}

/** Puts a shared task at the bottom of one of the viewer's columns. */
export async function placeSharedTask(taskId: string, columnId: string): Promise<void> {
  const { error } = await supabase.rpc("place_shared_task", {
    p_task_id: taskId,
    p_column_id: columnId,
  });
  if (error) throw error;
}

/** Moves, reorders or (un)archives the viewer's copy of a shared task. */
export async function updatePlacement(taskId: string, updates: PlacementUpdate): Promise<void> {
  const { error } = await supabase
    .from("task_share_placements")
    .update(updates)
    .eq("task_id", taskId);
  if (error) throw error;
}

/**
 * Declines a shared task, or removes it from the viewer's boards. The
 * creator keeps it and can share it again.
 */
export async function leaveSharedTask(taskId: string): Promise<void> {
  const { error } = await supabase.from("task_share_placements").delete().eq("task_id", taskId);
  if (error) throw error;
}

export interface ArchivedSharedTask {
  id: string;
  title: string;
  column_id: string;
  priority: Priority;
  completed_at: string | null;
  updated_at: string;
  shared: true;
}

type RawArchivedPlacement = {
  column_id: string;
  updated_at: string;
  task: { id: string; title: string; priority: Priority; completed_at: string | null } | null;
};

/** The viewer's archived shared tasks in a project (for the Archived panel). */
export async function listArchivedSharedTasks(
  projectId: string,
  search = ""
): Promise<ArchivedSharedTask[]> {
  const { data, error } = await supabase
    .from("task_share_placements")
    .select(`column_id, updated_at, ${PLACEMENT_TASK}(id, title, priority, completed_at)`)
    .eq("project_id", projectId)
    .eq("is_archived", true)
    .order("updated_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  const term = search.trim().toLowerCase();
  return ((data ?? []) as unknown as RawArchivedPlacement[])
    .filter((row) => row.task && (!term || row.task.title.toLowerCase().includes(term)))
    .map((row) => ({
      ...row.task!,
      column_id: row.column_id,
      updated_at: row.updated_at,
      shared: true as const,
    }));
}

export interface ShareSender {
  user_id: string;
  email: string;
  display_name: string | null;
}

/** The people who have shared tasks with the viewer. */
export async function listShareSenders(): Promise<ShareSender[]> {
  const { data, error } = await supabase.rpc("list_share_senders");
  if (error) throw error;
  return data ?? [];
}

export interface SharedTaskIds {
  /** Ids of shared tasks the viewer can see, created by them or not. */
  taskIds: string[];
  /** Share ids of the viewer's placements (to spot unshares). */
  shareIds: string[];
}

/** What the realtime feed watches: every shared task the viewer is part of. */
export async function listSharedTaskIds(): Promise<SharedTaskIds> {
  const [created, received] = await Promise.all([
    supabase.from("task_shares").select("task_id").limit(2000),
    supabase.from("task_share_placements").select("task_id, share_id").limit(2000),
  ]);
  if (created.error) throw created.error;
  if (received.error) throw received.error;
  const taskIds = new Set<string>();
  for (const row of created.data ?? []) taskIds.add(row.task_id);
  for (const row of received.data ?? []) taskIds.add(row.task_id);
  return {
    taskIds: [...taskIds].sort(),
    shareIds: (received.data ?? []).map((row) => row.share_id),
  };
}
