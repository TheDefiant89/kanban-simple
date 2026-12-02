import { lazy, Suspense } from "react";
import { Link, Outlet, useNavigate } from "react-router-dom";
import { LayoutGrid, LogOut, Moon, NotebookPen, Settings, Sun, SunMoon } from "lucide-react";
import { useAuth } from "@/features/auth/auth-context";
import { signOut } from "@/services/auth";
import { useThemeStore } from "@/store/theme-store";
import { useNotesStore } from "@/store/notes-store";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NeonBackdrop } from "@/components/shared/neon-backdrop";
import { toast } from "sonner";
import { cn, errorMessage } from "@/lib/utils";
import { SharedInboxButton } from "@/features/sharing/shared-inbox";
import { useSharedTaskSync } from "@/features/sharing/use-shared-task-sync";

// Loaded on first open: it brings the markdown renderer with it.
const NotesPanel = lazy(() => import("@/features/notes/notes-panel"));

export function AppLayout() {
  const { user } = useAuth();
  const { theme, setTheme } = useThemeStore();
  const navigate = useNavigate();
  const notesOpen = useNotesStore((s) => s.open);
  const toggleNotes = useNotesStore((s) => s.toggleOpen);
  useSharedTaskSync();

  const handleSignOut = async () => {
    try {
      await signOut();
      // Unsaved note drafts live in localStorage; don't leave them behind.
      useNotesStore.getState().reset();
      toast.success("Signed out");
      navigate("/login");
    } catch (error) {
      toast.error(errorMessage(error, "Failed to sign out"));
    }
  };

  const initials = user?.email?.slice(0, 2).toUpperCase() ?? "??";

  const iconBtn =
    "flex h-9 w-9 items-center justify-center rounded-[9px] border border-border bg-transparent text-muted-foreground transition-colors hover:bg-[color-mix(in_oklch,var(--foreground)_9%,transparent)] hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";

  // viewport-fit=cover (index.html) lets the page draw under the notch and
  // home indicator; the env() insets keep content clear of them. They're 0
  // on devices without those areas.
  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-background pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <NeonBackdrop />
      <header
        className="sticky top-0 z-40 flex h-[calc(58px+env(safe-area-inset-top))] short:h-[calc(44px+env(safe-area-inset-top))] items-center gap-3 border-b px-4 pt-[env(safe-area-inset-top)] backdrop-blur-[14px]"
        style={{ background: "var(--hdr)" }}
      >
        <Link to="/dashboard" className="flex items-center gap-2.5">
          <div className="bg-accent-grad neon flex h-[30px] w-[30px] items-center justify-center rounded-[9px] text-white">
            <LayoutGrid className="h-4 w-4" />
          </div>
          <span className="font-display hidden text-[16px] font-semibold sm:inline">
            Kanban<span style={{ color: "var(--accent-solid)" }}>.</span> Simple
            <span style={{ color: "var(--accent-solid)" }}>.</span>
          </span>
        </Link>

        <div className="ml-auto flex items-center gap-2">
          <SharedInboxButton className={iconBtn} />

          <button
            className={cn(
              iconBtn,
              notesOpen &&
                "border-[color-mix(in_oklch,var(--accent-solid)_45%,transparent)] bg-[color-mix(in_oklch,var(--accent-solid)_14%,transparent)] text-foreground"
            )}
            onClick={toggleNotes}
            aria-label={notesOpen ? "Close notes" : "Open notes"}
            aria-pressed={notesOpen}
            title="Notes"
          >
            <NotebookPen className="h-4 w-4" />
          </button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className={iconBtn} aria-label="Toggle theme">
                {theme === "dark" ? (
                  <Moon className="h-4 w-4" />
                ) : theme === "light" ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <SunMoon className="h-4 w-4" />
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setTheme("light")}>
                <Sun className="h-4 w-4" /> Light
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTheme("dark")}>
                <Moon className="h-4 w-4" /> Dark
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTheme("system")}>
                <SunMoon className="h-4 w-4" /> System
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Link to="/settings" className={iconBtn} aria-label="Settings">
            <Settings className="h-4 w-4" />
          </Link>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="ml-0.5 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Account menu"
              >
                <Avatar className="h-[34px] w-[34px]">
                  <AvatarFallback className="bg-accent-grad text-[13px] font-semibold text-white">
                    {initials}
                  </AvatarFallback>
                </Avatar>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel className="truncate max-w-48">{user?.email}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate("/settings")}>
                <Settings className="h-4 w-4" /> Settings
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={handleSignOut}>
                <LogOut className="h-4 w-4" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <div className="relative z-10 flex min-h-0 flex-1">
        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overflow-x-hidden pb-[env(safe-area-inset-bottom)]">
          <Outlet />
        </main>
        {notesOpen && (
          <Suspense fallback={null}>
            <NotesPanel />
          </Suspense>
        )}
      </div>
    </div>
  );
}
