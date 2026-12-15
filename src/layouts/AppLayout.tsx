import { lazy, Suspense } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import {
  CalendarDays,
  Check,
  Contrast,
  LogOut,
  Moon,
  MoonStar,
  NotebookPen,
  Settings,
  Sun,
  SunMoon,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/features/auth/auth-context";
import { signOut } from "@/services/auth";
import { isTheme, useThemeStore, type Theme } from "@/store/theme-store";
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
import { BrandMark } from "@/components/shared/brand-mark";
import { toast } from "sonner";
import { cn, errorMessage } from "@/lib/utils";
import { SharedInboxButton } from "@/features/sharing/shared-inbox";
import { useSharedTaskSync } from "@/features/sharing/use-shared-task-sync";

const THEME_OPTIONS: { id: Theme; label: string; icon: LucideIcon }[] = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Neon", icon: Moon },
  { id: "midnight", label: "Midnight", icon: MoonStar },
  { id: "mono", label: "Mono", icon: Contrast },
  { id: "system", label: "System", icon: SunMoon },
];

/** Wrapper props that scope the theme tokens, so a preview draws that variant. */
function themeScope(theme: Exclude<Theme, "system">): {
  className?: string;
  "data-theme"?: string;
} {
  switch (theme) {
    case "light":
      return { "data-theme": "light" };
    case "dark":
      return { className: "dark" };
    case "midnight":
      return { className: "dark", "data-theme": "midnight" };
    case "mono":
      return { "data-theme": "mono" };
  }
}

/** The 14 px mark as it looks in `theme`, whatever the current theme is. */
function ThemePreview({ theme }: { theme: Theme }) {
  const mark = <BrandMark size={14} className="block shadow-none" />;
  if (theme === "system") {
    // Light and Neon split on the diagonal.
    return (
      <span className="relative block h-3.5 w-3.5 shrink-0">
        <span {...themeScope("light")} className="absolute inset-0">
          {mark}
        </span>
        <span
          {...themeScope("dark")}
          className="dark absolute inset-0"
          style={{ clipPath: "polygon(100% 0, 100% 100%, 0 100%)" }}
        >
          {mark}
        </span>
      </span>
    );
  }
  const { className, ...rest } = themeScope(theme);
  return (
    <span {...rest} className={cn("block shrink-0", className)}>
      {theme === "mono" ? (
        // The ink tile vanishes on a dark menu; a hairline keeps its shape.
        <BrandMark size={14} className="block shadow-none ring-1 ring-border-strong" />
      ) : (
        mark
      )}
    </span>
  );
}

// Loaded on first open: it brings the markdown renderer with it.
const NotesPanel = lazy(() => import("@/features/notes/notes-panel"));

export function AppLayout() {
  const { user } = useAuth();
  const { theme, setTheme } = useThemeStore();
  const navigate = useNavigate();
  const onCalendar = useLocation().pathname.startsWith("/calendar");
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

  const ThemeIcon = THEME_OPTIONS.find((option) => option.id === theme)?.icon ?? Moon;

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
          <BrandMark size={30} />
          <span className="font-display hidden text-[16px] font-semibold sm:inline">
            Kanban<span style={{ color: "var(--accent-solid)" }}>.</span> Simple
            <span style={{ color: "var(--accent-solid)" }}>.</span>
          </span>
        </Link>

        <div className="ml-auto flex items-center gap-2">
          <Link
            to="/calendar"
            className={cn(
              iconBtn,
              onCalendar &&
                "border-[color-mix(in_oklch,var(--accent-solid)_45%,transparent)] bg-[color-mix(in_oklch,var(--accent-solid)_14%,transparent)] text-foreground"
            )}
            aria-label="Calendar"
            aria-current={onCalendar ? "page" : undefined}
            title="Calendar"
          >
            <CalendarDays className="h-4 w-4" />
          </Link>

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
              <button className={iconBtn} aria-label="Toggle theme" title="Theme">
                <ThemeIcon className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-40">
              <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
                Theme
              </DropdownMenuLabel>
              <DropdownMenuPrimitive.RadioGroup
                value={theme}
                onValueChange={(value) => isTheme(value) && setTheme(value)}
              >
                {THEME_OPTIONS.map((option) => (
                  <DropdownMenuPrimitive.RadioItem
                    key={option.id}
                    value={option.id}
                    className="relative flex cursor-pointer select-none items-center gap-2.5 rounded-sm py-1.5 pl-2 pr-8 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground"
                  >
                    <ThemePreview theme={option.id} />
                    {option.label}
                    <span className="absolute right-2 flex h-3.5 w-3.5 items-center justify-center">
                      <DropdownMenuPrimitive.ItemIndicator>
                        <Check className="h-4 w-4" />
                      </DropdownMenuPrimitive.ItemIndicator>
                    </span>
                  </DropdownMenuPrimitive.RadioItem>
                ))}
              </DropdownMenuPrimitive.RadioGroup>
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
