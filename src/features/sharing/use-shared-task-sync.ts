import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/supabase/client";
import { queryKeys } from "@/lib/query-client";
import { useAuth } from "@/features/auth/auth-context";
import { listSharedTaskIds } from "@/services/sharing";

// Realtime's `in` filter takes at most 100 values per subscription.
const IN_FILTER_LIMIT = 100;
const REFRESH_DELAY_MS = 300;

/**
 * Keeps shared tasks live for everyone on them. Watches:
 *  - UPDATEs of every shared task the viewer is part of (subtask changes
 *    touch their task, so they arrive here too) -> refresh boards;
 *  - the viewer's own placements: a new share lands in the inbox, and a
 *    removed one (the creator unshared or deleted the task) leaves the board.
 * Realtime applies RLS to inserts and updates, so only rows the viewer may
 * read arrive. Deletes carry just the primary key and aren't filtered, so
 * they're matched against the viewer's own share ids.
 */
export function useSharedTaskSync() {
  const { user } = useAuth();
  const userId = user?.id;
  const queryClient = useQueryClient();

  const ids = useQuery({
    queryKey: queryKeys.sharedTaskIds,
    queryFn: listSharedTaskIds,
    enabled: !!userId,
    staleTime: 60_000,
  });

  const shareIds = useRef(new Set<string>());
  shareIds.current = new Set(ids.data?.shareIds ?? []);
  const taskKey = (ids.data?.taskIds ?? []).join(",");

  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Several events often arrive together (a save touches the task and
    // its subtasks); refresh once.
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: queryKeys.tasksAll });
        queryClient.invalidateQueries({ queryKey: queryKeys.sharedInbox });
        queryClient.invalidateQueries({ queryKey: queryKeys.sharedTaskIds });
        queryClient.invalidateQueries({ queryKey: queryKeys.projects });
      }, REFRESH_DELAY_MS);
    };

    const channel = supabase.channel(`shared-tasks:${userId}`);
    channel
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "task_share_placements",
          filter: `recipient_id=eq.${userId}`,
        },
        () => {
          toast.info("A task was shared with you", {
            id: "task-shared-with-you",
            description: "Open the inbox in the top bar to add it to a board.",
          });
          refresh();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "task_share_placements",
          filter: `recipient_id=eq.${userId}`,
        },
        refresh
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "task_share_placements" },
        (payload) => {
          const shareId = (payload.old as { share_id?: string } | null)?.share_id;
          if (shareId && shareIds.current.has(shareId)) refresh();
        }
      );

    const taskIds = taskKey ? taskKey.split(",") : [];
    for (let i = 0; i < taskIds.length; i += IN_FILTER_LIMIT) {
      const chunk = taskIds.slice(i, i + IN_FILTER_LIMIT);
      channel.on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "tasks", filter: `id=in.(${chunk.join(",")})` },
        refresh
      );
    }

    channel.subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [userId, taskKey, queryClient]);
}
