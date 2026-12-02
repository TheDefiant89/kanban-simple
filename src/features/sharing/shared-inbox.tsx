import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarClock, CheckSquare, Inbox, Loader2, Plus, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { queryKeys } from "@/lib/query-client";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { listProjects } from "@/services/projects";
import { listColumns } from "@/services/columns";
import type { InboxItem } from "@/services/sharing";
import {
  senderLabel,
  useInboxMutations,
  useShareSenders,
  useSharedInbox,
} from "@/features/sharing/use-sharing";

/**
 * Header button for tasks shared with the viewer that aren't on a board
 * yet, with a count badge. Opens the inbox, where each task is added to a
 * project and column of the viewer's choosing, or declined.
 */
export function SharedInboxButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const inbox = useSharedInbox();
  const count = inbox.data?.length ?? 0;

  return (
    <>
      <button
        className={cn(className, "relative")}
        onClick={() => setOpen(true)}
        aria-label={count > 0 ? `Shared with you: ${count} waiting` : "Shared with you"}
        title="Shared with you"
      >
        <Inbox className="h-4 w-4" />
        {count > 0 && (
          <span className="bg-accent-grad absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10.5px] font-semibold leading-none text-white">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>
      <SharedInboxDialog
        open={open}
        onOpenChange={setOpen}
        items={inbox.data}
        loading={inbox.isLoading}
      />
    </>
  );
}

function SharedInboxDialog({
  open,
  onOpenChange,
  items,
  loading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: InboxItem[] | undefined;
  loading: boolean;
}) {
  const senders = useShareSenders(open);
  const senderById = useMemo(
    () => new Map((senders.data ?? []).map((s) => [s.user_id, s])),
    [senders.data]
  );
  // The projects list is only needed while the inbox is open.
  const projects = useQuery({
    queryKey: [...queryKeys.projects, "inbox-targets"],
    queryFn: () => listProjects(false),
    enabled: open,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-1.5rem)] flex-col sm:max-h-[85vh] sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Shared with you</DialogTitle>
          <DialogDescription>
            Tasks others shared with you. Add each to one of your boards; changes either of you make
            show up for both.
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-1 scrollbar-thin">
          {loading ? (
            <>
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </>
          ) : !items || items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center">
              <Inbox className="h-6 w-6 text-muted-foreground" />
              <p className="text-sm font-medium">Nothing waiting</p>
              <p className="text-xs text-muted-foreground">
                When someone shares a task with you, it shows up here.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <InboxRow
                key={item.shareId}
                item={item}
                from={senderLabel(senderById.get(item.task.user_id))}
                projects={projects.data ?? []}
                projectsLoading={projects.isLoading}
                onPlaced={() => items.length === 1 && onOpenChange(false)}
              />
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function InboxRow({
  item,
  from,
  projects,
  projectsLoading,
  onPlaced,
}: {
  item: InboxItem;
  from: string;
  projects: { id: string; name: string; slug: string; color: string }[];
  projectsLoading: boolean;
  onPlaced: () => void;
}) {
  const navigate = useNavigate();
  const { place, decline } = useInboxMutations();
  const [picking, setPicking] = useState(false);
  const [confirmDecline, setConfirmDecline] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [columnId, setColumnId] = useState("");

  const columns = useQuery({
    queryKey: queryKeys.columns(projectId),
    queryFn: () => listColumns(projectId),
    enabled: picking && !!projectId,
  });
  const sortedColumns = useMemo(
    () => [...(columns.data ?? [])].sort((a, b) => a.position - b.position),
    [columns.data]
  );

  // Default to the first project and its first column.
  useEffect(() => {
    if (picking && !projectId && projects.length > 0) setProjectId(projects[0].id);
  }, [picking, projectId, projects]);
  useEffect(() => {
    if (sortedColumns.length > 0 && !sortedColumns.some((c) => c.id === columnId)) {
      setColumnId(sortedColumns[0].id);
    }
  }, [sortedColumns, columnId]);

  const { task } = item;
  const project = projects.find((p) => p.id === projectId);
  const column = sortedColumns.find((c) => c.id === columnId);

  const add = () => {
    if (!project || !column) return;
    place.mutate(
      { taskId: task.id, columnId: column.id, projectId: project.id },
      {
        onSuccess: () => {
          toast.success(`Added to ${project.name} · ${column.name}`, {
            action: { label: "Open", onClick: () => navigate(`/board/${project.slug}`) },
          });
          onPlaced();
        },
      }
    );
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p
            className={cn(
              "text-sm font-medium leading-snug",
              task.completed_at && "text-muted-foreground line-through"
            )}
          >
            {task.title}
          </p>
          <p className="text-xs text-muted-foreground">
            From {from} · {formatDate(item.receivedAt)}
          </p>
        </div>
      </div>

      {task.description && (
        <p className="line-clamp-2 whitespace-pre-line text-xs text-muted-foreground">
          {task.description}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <PriorityBadge priority={task.priority} />
        {task.due_date && (
          <span className="inline-flex items-center gap-1">
            <CalendarClock className="h-3 w-3" /> {formatDate(task.due_date, "MMM d")}
          </span>
        )}
        {task.subtaskCount > 0 && (
          <span className="inline-flex items-center gap-1">
            <CheckSquare className="h-3 w-3" /> {task.subtaskDone}/{task.subtaskCount}
          </span>
        )}
      </div>

      {picking ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {projectsLoading ? (
            <Skeleton className="h-9 flex-1" />
          ) : projects.length === 0 ? (
            <p className="flex-1 text-xs text-muted-foreground">
              Create a project first, then add this task to it.
            </p>
          ) : (
            <>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger className="min-w-0 flex-1" aria-label="Project">
                  <SelectValue placeholder="Project" />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={columnId}
                onValueChange={setColumnId}
                disabled={columns.isLoading || sortedColumns.length === 0}
              >
                <SelectTrigger className="min-w-0 flex-1" aria-label="Column">
                  <SelectValue placeholder={columns.isLoading ? "Loading…" : "No columns"} />
                </SelectTrigger>
                <SelectContent>
                  {sortedColumns.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setPicking(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={add}
              disabled={!project || !column || place.isPending}
            >
              {place.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Add
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end gap-2">
          {confirmDecline ? (
            <>
              <span className="mr-auto self-center text-xs text-muted-foreground">
                Decline? {from} keeps the task.
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setConfirmDecline(false)}
              >
                Keep
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive"
                disabled={decline.isPending}
                onClick={() => decline.mutate(task.id)}
              >
                Decline
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                onClick={() => setConfirmDecline(true)}
              >
                <X className="h-3.5 w-3.5" /> Decline
              </Button>
              <Button type="button" size="sm" onClick={() => setPicking(true)}>
                <Plus className="h-3.5 w-3.5" /> Add to board
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
