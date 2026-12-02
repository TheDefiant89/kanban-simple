// Hand-written types mirroring supabase/migrations/20260703000000_initial_schema.sql.
// Regenerate with `supabase gen types typescript` once a live project exists
// if you want generated types instead.

export type Priority = "low" | "medium" | "high" | "critical";
export type RecurrenceType = "none" | "daily" | "weekly" | "monthly" | "custom";
export type ColumnSort = "custom" | "priority" | "due_date" | "name" | "tag";

export type Profile = {
  id: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  /** Days after completion before tasks are auto-archived; null = off. */
  auto_archive_days: number | null;
  created_at: string;
  updated_at: string;
};

export type Project = {
  id: string;
  user_id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
};

export type Column = {
  id: string;
  project_id: string;
  user_id: string;
  name: string;
  color: string;
  position: number;
  is_collapsed: boolean;
  /** Display order of the column's tasks; "custom" is drag-and-drop order. */
  sort_by: ColumnSort;
  created_at: string;
  updated_at: string;
};

export type Task = {
  id: string;
  project_id: string;
  column_id: string;
  user_id: string;
  title: string;
  description: string | null;
  position: number;
  priority: Priority;
  start_date: string | null;
  due_date: string | null;
  completed_at: string | null;
  is_archived: boolean;
  recurrence_type: RecurrenceType;
  recurrence_cron: string | null;
  recurrence_parent_id: string | null;
  /** The note this task was created from, if any. */
  note_id: string | null;
  created_at: string;
  updated_at: string;
};

export type Subtask = {
  id: string;
  task_id: string;
  user_id: string;
  title: string;
  is_completed: boolean;
  position: number;
  /** The sub-note this subtask was created from, if any. */
  note_id: string | null;
  created_at: string;
  updated_at: string;
};

export type Tag = {
  id: string;
  user_id: string;
  name: string;
  color: string;
  created_at: string;
  updated_at: string;
};

export type Note = {
  id: string;
  user_id: string;
  /** Unique per user (case-insensitive); may not contain [ ] | # */
  title: string;
  /** Markdown. The first [[Title]] link names the note's parent. */
  content: string;
  created_at: string;
  updated_at: string;
};

export type TaskTag = {
  task_id: string;
  tag_id: string;
  user_id: string;
  created_at: string;
};

/** The creator's side of a share: who a task is shared with (by email). */
export type TaskShare = {
  id: string;
  task_id: string;
  owner_id: string;
  recipient_email: string;
  created_at: string;
};

/**
 * A recipient's side of a share: where the shared task sits on their own
 * boards. column_id/project_id null = still in their inbox.
 */
export type TaskSharePlacement = {
  share_id: string;
  task_id: string;
  recipient_id: string;
  project_id: string | null;
  column_id: string | null;
  position: number;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
};

export type ActivityLogEntry = {
  id: string;
  user_id: string;
  project_id: string | null;
  task_id: string | null;
  action: string;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: Profile;
        Insert: Partial<Profile> & { id: string; email: string };
        Update: Partial<Profile>;
        Relationships: [];
      };
      projects: {
        Row: Project;
        Insert: Partial<Project> & { user_id: string; name: string };
        Update: Partial<Project>;
        Relationships: [];
      };
      columns: {
        Row: Column;
        Insert: Partial<Column> & { project_id: string; name: string };
        Update: Partial<Column>;
        Relationships: [];
      };
      tasks: {
        Row: Task;
        Insert: Partial<Task> & {
          project_id: string;
          column_id: string;
          title: string;
        };
        Update: Partial<Task>;
        Relationships: [];
      };
      subtasks: {
        Row: Subtask;
        Insert: Partial<Subtask> & { task_id: string; title: string };
        Update: Partial<Subtask>;
        Relationships: [];
      };
      tags: {
        Row: Tag;
        Insert: Partial<Tag> & { name: string };
        Update: Partial<Tag>;
        Relationships: [];
      };
      notes: {
        Row: Note;
        Insert: Partial<Note> & { title: string };
        Update: Partial<Note>;
        Relationships: [];
      };
      task_tags: {
        Row: TaskTag;
        Insert: Partial<TaskTag> & { task_id: string; tag_id: string };
        Update: Partial<TaskTag>;
        Relationships: [];
      };
      task_shares: {
        Row: TaskShare;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      task_share_placements: {
        Row: TaskSharePlacement;
        Insert: never;
        Update: Partial<Pick<TaskSharePlacement, "column_id" | "position" | "is_archived">>;
        Relationships: [];
      };
      activity_log: {
        Row: ActivityLogEntry;
        Insert: Partial<ActivityLogEntry> & { user_id: string; action: string };
        Update: Partial<ActivityLogEntry>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      delete_own_account: {
        Args: { current_password: string };
        Returns: "ok" | "incorrect_password" | "locked_out";
      };
      change_own_password: {
        Args: { current_password: string; new_password: string };
        Returns: "ok" | "incorrect_password" | "locked_out";
      };
      reorder_tasks: {
        Args: { updates: { id: string; position: number; column_id?: string }[] };
        Returns: undefined;
      };
      reorder_columns: {
        Args: { updates: { id: string; position: number }[] };
        Returns: undefined;
      };
      create_project_with_columns: {
        Args: {
          p_name: string;
          p_slug: string;
          p_description: string | null;
          p_color: string;
          p_columns: { name: string; color: string }[];
        };
        Returns: Database["public"]["Tables"]["projects"]["Row"];
      };
      duplicate_project: {
        Args: { p_source_id: string; p_name: string; p_slug: string };
        Returns: Database["public"]["Tables"]["projects"]["Row"];
      };
      duplicate_task: {
        Args: { p_task_id: string };
        Returns: string;
      };
      convert_note_to_task: {
        Args: { p_note_id: string; p_column_id: string; p_child_note_ids: string[] };
        Returns: string;
      };
      sync_note_task_subtasks: {
        Args: { p_task_id: string; p_child_note_ids: string[] };
        Returns: number;
      };
      share_task: {
        Args: { p_task_id: string; p_email: string };
        Returns: undefined;
      };
      place_shared_task: {
        Args: { p_task_id: string; p_column_id: string };
        Returns: undefined;
      };
      list_share_senders: {
        Args: Record<string, never>;
        Returns: { user_id: string; email: string; display_name: string | null }[];
      };
      project_task_stats: {
        Args: { p_today: string };
        Returns: {
          project_id: string;
          task_count: number;
          completed_count: number;
          overdue_count: number;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
