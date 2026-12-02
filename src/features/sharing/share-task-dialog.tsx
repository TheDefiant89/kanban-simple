import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Mail, UserMinus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/dates";
import { useShareMutations, useTaskShares } from "@/features/sharing/use-sharing";

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const MAX_SHARES_PER_TASK = 20;

interface ShareTaskDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taskId: string;
  taskTitle: string;
}

/** The creator's sharing controls for one task: share by email, unshare. */
export function ShareTaskDialog({ open, onOpenChange, taskId, taskTitle }: ShareTaskDialogProps) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const shares = useTaskShares(open ? taskId : undefined);
  const { share, unshare } = useShareMutations(taskId);
  const list = shares.data ?? [];
  const full = list.length >= MAX_SHARES_PER_TASK;

  useEffect(() => {
    if (!open) {
      setEmail("");
      setError(null);
    }
  }, [open]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const value = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(value) || value.length > 254) {
      setError("Enter a valid email address");
      return;
    }
    if (list.some((s) => s.recipient_email === value)) {
      setError("Already shared with this email");
      return;
    }
    setError(null);
    share.mutate(value, {
      onSuccess: () => {
        setEmail("");
        // The same reply whether or not the address has an account.
        toast.success(`Shared with ${value}`, {
          description: "If they don't have an account yet, it'll be waiting when they sign up.",
        });
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Share task</DialogTitle>
          <DialogDescription>
            <span className="block truncate font-medium text-foreground">{taskTitle}</span>
            People you share with can edit it and its subtasks. It lands in their inbox for them to
            put on a board. Only you can delete it or stop sharing.
          </DialogDescription>
        </DialogHeader>

        <form className="flex flex-col gap-1.5" onSubmit={submit} noValidate>
          <Label htmlFor="share-email">Email</Label>
          <div className="flex gap-2">
            <Input
              id="share-email"
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="name@example.com"
              value={email}
              maxLength={254}
              disabled={full}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError(null);
              }}
              aria-invalid={!!error}
              autoFocus
            />
            <Button type="submit" disabled={share.isPending || full || !email.trim()}>
              {share.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Share
            </Button>
          </div>
          {error && <p className="text-xs text-destructive">{error}</p>}
          {full && (
            <p className="text-xs text-muted-foreground">
              A task can be shared with up to {MAX_SHARES_PER_TASK} people.
            </p>
          )}
        </form>

        <div className="flex flex-col gap-2">
          <Label>Shared with</Label>
          {shares.isLoading ? (
            <Skeleton className="h-10 w-full" />
          ) : list.length === 0 ? (
            <p className="text-sm text-muted-foreground">Not shared with anyone yet.</p>
          ) : (
            <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto scrollbar-thin">
              {list.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center gap-2 rounded-md px-1 py-1.5 hover:bg-accent/50"
                >
                  <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{entry.recipient_email}</p>
                    <p className="text-xs text-muted-foreground">
                      Shared {formatDate(entry.created_at)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    disabled={unshare.isPending && unshare.variables === entry.id}
                    onClick={() => unshare.mutate(entry.id)}
                    aria-label={`Stop sharing with ${entry.recipient_email}`}
                  >
                    <UserMinus className="h-3.5 w-3.5" /> Unshare
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
