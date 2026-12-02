import { describe, expect, it } from "vitest";
import type { Task, TaskWithRelations } from "@/types";
import {
  isSharedByMe,
  isSharedWithMe,
  splitSharedUpdate,
  viewOfSavedRow,
  withPlacement,
} from "./shared-task";

function makeTask(overrides: Partial<TaskWithRelations> = {}): TaskWithRelations {
  return {
    id: "t1",
    project_id: "owner-project",
    column_id: "owner-column",
    user_id: "owner",
    title: "Task",
    description: null,
    position: 7,
    priority: "medium",
    start_date: null,
    due_date: null,
    completed_at: null,
    is_archived: false,
    recurrence_type: "none",
    recurrence_cron: null,
    recurrence_parent_id: null,
    note_id: "owner-note",
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    subtasks: [
      {
        id: "s1",
        task_id: "t1",
        user_id: "owner",
        title: "Sub",
        is_completed: false,
        position: 0,
        note_id: "owner-subnote",
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ],
    tags: [],
    ...overrides,
  };
}

const placement = {
  project_id: "my-project",
  column_id: "my-column",
  position: 2,
  is_archived: false,
};

describe("withPlacement", () => {
  it("puts the recipient's placement over the creator's and marks the sender", () => {
    const view = withPlacement(makeTask({ sharedWithCount: 3 }), placement);
    expect(view).toMatchObject({
      project_id: "my-project",
      column_id: "my-column",
      position: 2,
      is_archived: false,
      sharedBy: "owner",
      sharedWithCount: undefined,
    });
  });

  it("drops the creator's note links", () => {
    const view = withPlacement(makeTask(), placement);
    expect(view.note_id).toBeNull();
    expect(view.subtasks[0].note_id).toBeNull();
  });
});

describe("isSharedWithMe / isSharedByMe", () => {
  it("tells the two sides apart", () => {
    expect(isSharedWithMe(makeTask({ sharedBy: "owner" }))).toBe(true);
    expect(isSharedByMe(makeTask({ sharedBy: "owner" }))).toBe(false);
    expect(isSharedByMe(makeTask({ sharedWithCount: 1 }))).toBe(true);
    expect(isSharedWithMe(makeTask({ sharedWithCount: 1 }))).toBe(false);
    expect(isSharedByMe(makeTask())).toBe(false);
  });
});

describe("splitSharedUpdate", () => {
  const shared = withPlacement(makeTask(), placement);

  it("sends content to the task and changed placement fields to the placement", () => {
    const { content, placement: moved } = splitSharedUpdate(shared, {
      title: "New",
      priority: "high",
      column_id: "my-other-column",
      is_archived: true,
    });
    expect(content).toEqual({ title: "New", priority: "high" });
    expect(moved).toEqual({ column_id: "my-other-column", is_archived: true });
  });

  it("drops unchanged placement fields and creator-only recurrence fields", () => {
    const { content, placement: moved } = splitSharedUpdate(shared, {
      title: "Same column",
      column_id: "my-column",
      recurrence_type: "none",
      recurrence_cron: null,
    });
    expect(content).toEqual({ title: "Same column" });
    expect(moved).toEqual({});
  });
});

describe("viewOfSavedRow", () => {
  const row: Task = { ...makeTask(), title: "Saved" };

  it("returns the row untouched for the viewer's own tasks", () => {
    expect(viewOfSavedRow(makeTask(), row)).toBe(row);
  });

  it("keeps the recipient's placement instead of the creator's", () => {
    const before = withPlacement(makeTask(), placement);
    expect(viewOfSavedRow(before, row)).toMatchObject({
      title: "Saved",
      project_id: "my-project",
      column_id: "my-column",
      position: 2,
      note_id: null,
    });
  });

  it("applies a placement change saved alongside", () => {
    const before = withPlacement(makeTask(), placement);
    expect(
      viewOfSavedRow(before, row, { column_id: "elsewhere", is_archived: true })
    ).toMatchObject({ column_id: "elsewhere", is_archived: true, position: 2 });
  });
});
