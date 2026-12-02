import type { Tag, Task, TaskWithRelations } from "@/types";

export type RawTask = Task & {
  subtasks: TaskWithRelations["subtasks"];
  task_tags: { tag_id: string; tags: Tag | null }[];
  /** The creator's share rows; always empty for anyone else (RLS). */
  task_shares?: { id: string }[];
};

export function hydrate(raw: RawTask): TaskWithRelations {
  const { task_tags, subtasks, task_shares, ...task } = raw;
  const hydrated: TaskWithRelations = {
    ...task,
    subtasks: [...subtasks].sort((a, b) => a.position - b.position),
    tags: task_tags.map((tt) => tt.tags).filter((t): t is Tag => t !== null),
  };
  if (task_shares && task_shares.length > 0) hydrated.sharedWithCount = task_shares.length;
  return hydrated;
}

// task_shares is hinted by its FK name: task_share_placements also links
// tasks and task_shares, which PostgREST could otherwise read as a second
// (many-to-many) relationship.
export const TASK_SELECT =
  "*, subtasks(*), task_tags(tag_id, tags(*)), task_shares!task_shares_task_id_fkey(id)";
