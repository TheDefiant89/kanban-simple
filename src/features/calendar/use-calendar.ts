import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useAuth } from "@/features/auth/auth-context";
import { queryKeys } from "@/lib/query-client";
import { listProjects } from "@/services/projects";
import { listCalendarTasks, updateTask } from "@/services/tasks";
import { DEFAULT_CAPACITY, rescheduleUpdates, type CalendarTask } from "./workload";

export function useCalendarTasks() {
  const { user } = useAuth();
  return useQuery({
    queryKey: queryKeys.calendarTasks,
    queryFn: () => listCalendarTasks(user!.id),
    enabled: !!user,
    // Boards edit tasks under their own keys; always catch up on open.
    refetchOnMount: "always",
  });
}

export function useCalendarProjects() {
  return useQuery({
    queryKey: [...queryKeys.projects, "__calendar"],
    queryFn: () => listProjects(false),
  });
}

/** Moves a task to another calendar day, optimistically. */
export function useRescheduleTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ task, day }: { task: CalendarTask; day: string }) =>
      updateTask(task.id, rescheduleUpdates(task, day)),
    onMutate: async ({ task, day }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.calendarTasks });
      const previous = queryClient.getQueryData<CalendarTask[]>(queryKeys.calendarTasks);
      const updates = rescheduleUpdates(task, day);
      queryClient.setQueryData<CalendarTask[]>(queryKeys.calendarTasks, (tasks) =>
        tasks?.map((t) => (t.id === task.id ? { ...t, ...updates } : t))
      );
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.calendarTasks, context.previous);
    },
    onSuccess: (_data, { task }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.tasks(task.project_id) });
      // Dashboard overdue counts.
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects, exact: false });
    },
    meta: { errorMessage: "Failed to move task" },
  });
}

/** Calendar settings, remembered per browser. Capacity is in effort points per day. */
interface CalendarPrefs {
  capacity: number;
  view: "month" | "week";
  showCompleted: boolean;
  setCapacity: (capacity: number) => void;
  setView: (view: "month" | "week") => void;
  setShowCompleted: (show: boolean) => void;
}

export const useCalendarPrefs = create<CalendarPrefs>()(
  persist(
    (set) => ({
      capacity: DEFAULT_CAPACITY,
      view: "month",
      showCompleted: false,
      setCapacity: (capacity) => set({ capacity: Math.min(50, Math.max(1, Math.round(capacity))) }),
      setView: (view) => set({ view }),
      setShowCompleted: (showCompleted) => set({ showCompleted }),
    }),
    { name: "calendar-prefs" }
  )
);
