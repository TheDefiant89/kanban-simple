import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { queryKeys } from "@/lib/query-client";
import {
  leaveSharedTask,
  listShareSenders,
  listSharedInbox,
  listTaskShares,
  placeSharedTask,
  shareTask,
  unshareTask,
  type ShareSender,
} from "@/services/sharing";

// ---------------------------------------------------------------------------
// Creator side
// ---------------------------------------------------------------------------

export function useTaskShares(taskId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.taskShares(taskId ?? ""),
    queryFn: () => listTaskShares(taskId!),
    enabled: !!taskId,
  });
}

export function useShareMutations(taskId: string) {
  const queryClient = useQueryClient();
  const afterChange = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.taskShares(taskId) });
    // Cards show who a task is shared with; the realtime feed watches it.
    queryClient.invalidateQueries({ queryKey: queryKeys.tasksAll });
    queryClient.invalidateQueries({ queryKey: queryKeys.sharedTaskIds });
  };

  const share = useMutation({
    mutationFn: (email: string) => shareTask(taskId, email),
    onSuccess: afterChange,
    meta: { errorMessage: "Failed to share task" },
  });

  const unshare = useMutation({
    mutationFn: unshareTask,
    onSuccess: () => {
      afterChange();
      toast.success("Stopped sharing");
    },
    meta: { errorMessage: "Failed to stop sharing" },
  });

  return { share, unshare };
}

// ---------------------------------------------------------------------------
// Recipient side
// ---------------------------------------------------------------------------

export function useSharedInbox(enabled = true) {
  return useQuery({
    queryKey: queryKeys.sharedInbox,
    queryFn: listSharedInbox,
    enabled,
    // New shares also arrive over realtime; this covers a dropped socket.
    refetchOnWindowFocus: true,
  });
}

export function useInboxMutations() {
  const queryClient = useQueryClient();

  const place = useMutation({
    mutationFn: ({ taskId, columnId }: { taskId: string; columnId: string; projectId: string }) =>
      placeSharedTask(taskId, columnId),
    onSuccess: (_data, { projectId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sharedInbox });
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks(projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects });
    },
    meta: { errorMessage: "Failed to add task to board" },
  });

  const decline = useMutation({
    mutationFn: leaveSharedTask,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sharedInbox });
      queryClient.invalidateQueries({ queryKey: queryKeys.sharedTaskIds });
      toast.success("Declined");
    },
    meta: { errorMessage: "Failed to decline task" },
  });

  return { place, decline };
}

export function useShareSenders(enabled = true) {
  return useQuery({
    queryKey: queryKeys.shareSenders,
    queryFn: listShareSenders,
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function senderLabel(sender: ShareSender | undefined): string {
  if (!sender) return "someone";
  return sender.display_name?.trim() || sender.email;
}

/** "Alice" (or alice@x.com) for the creator of a task shared with the viewer. */
export function useSenderLabel(userId: string | undefined): string {
  const { data } = useShareSenders(!!userId);
  return senderLabel(data?.find((s) => s.user_id === userId));
}
