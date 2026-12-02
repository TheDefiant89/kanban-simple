# Kanban

A fast, modern Kanban board application — built with React 19, TypeScript, Vite and
Tailwind CSS on the frontend, and Supabase (Postgres, Auth, Row Level Security) as the
only backend. The app compiles to static files and deploys directly to GitHub Pages;
there is no server to run or maintain after deployment.

Projects, boards, columns, tasks, subtasks, tags, filtering/search, drag-and-drop
reordering, a lightweight recurring-task engine, CSV export and account deletion are
all included. See [Features](#features) below for the full list.

## Tech stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui (Radix primitives)
- **Routing:** React Router 7
- **Data/state:** TanStack Query (server state) + Zustand (UI state: theme, filters)
- **Drag and drop:** dnd-kit
- **Forms & validation:** React Hook Form + Zod
- **Dates:** date-fns
- **Backend:** Supabase — Postgres, Auth, Row Level Security, Storage (future-ready)

## Features

- **Auth:** sign up, sign in, sign out, email verification, forgot/reset password,
  change password, persistent sessions. Every table is protected by Row Level Security
  so a user can only ever see their own data (and tasks explicitly shared with them).
- **Dashboard:** unlimited projects shown as tiles with task/completed/overdue counts,
  search, sort (name / created / recently updated), create/rename/duplicate/archive/delete.
- **Board:** default columns (Backlog, Todo, In Progress, Review, Done), plus create,
  rename, recolor, collapse, delete and drag-to-reorder columns.
- **Tasks:** title, description, start/due/completion dates, priority (Low → Critical),
  multiple custom coloured tags, unlimited subtasks with progress ("4 / 10 completed"),
  create/edit/duplicate/archive/delete, drag-and-drop within and across columns with
  optimistic updates persisted immediately to Supabase.
- **Quick-add:** "Add task" at the bottom of a column opens an inline box: type a title
  and press Enter, then keep typing the next one. Pasting several lines offers one task
  per line (up to 20). "Add with details…" opens the full task dialog with the title
  filled in.
- **Keyboard shortcuts** (on the board, when not typing): `N` add a task to the first
  column, `/` search, `C` show/hide completed tasks, `Esc` close the add-task box or a
  dialog, `?` list the shortcuts.
- **Recurring tasks:** None / Daily / Weekly / Monthly / Custom (cron string, stored for
  a future scheduler). Completing a recurring task keeps its own completion record and
  spawns the next occurrence automatically via a Postgres trigger — see
  [Recurring tasks](#recurring-tasks) below.
- **Notes:** a markdown notebook in a side panel (the notebook icon in the header),
  grouped into a folder tree with `[[wikilinks]]`. Convert a note into a task and its
  sub-notes become subtasks; the task and note stay linked both ways — see
  [Notes](#notes) below.
- **Task sharing:** share a task with other users by email. It arrives in their
  "Shared with you" inbox, where they add it to any of their own projects and columns.
  Everyone edits the same task (content, dates, completion, subtasks stay in sync, live
  over Supabase Realtime); placement, tags and archiving stay personal. Only the creator
  can share, unshare or delete — see [Task sharing](#task-sharing) below.
- **Filtering & search:** All / Overdue / Today / Tomorrow / This Week / This Month /
  No Due Date / Completed, multi-select priority filter, multi-select tag filter, and
  live search across title, description and tags. Completed tasks are hidden by default.
- **How-to guide:** an illustrated guide to every feature at `/help`, linked from
  Settings — see [Help page screenshots](#help-page-screenshots) below.
- **Settings:** view email, change password, sign out, export all data as CSV, delete
  account (with confirmation).
- **UI:** responsive (mobile/tablet/desktop), light/dark/system theme, loading
  skeletons, empty states, toast notifications, sticky nav, floating action button on
  mobile. On phones the board shows one column per screen (swipe sideways to move between
  them, snapping to each column) and swiping scrolls normally; press and hold a card or
  column header to drag it.

## Project structure

```
src/
  components/ui/       shadcn/ui primitives (button, dialog, select, ...)
  components/shared/   small reusable pieces (empty state, color picker, priority badge)
  features/            feature modules (auth, dashboard, board, tasks) — hooks + UI
  pages/               route-level page components
  layouts/              AppLayout, AuthLayout, route guards
  services/              Supabase query/mutation functions, one file per entity
  store/                 Zustand stores (theme, filters)
  supabase/              Supabase client
  types/                 database + domain TypeScript types
  lib/                    utils, date helpers, filter matching, query client
supabase/
  migrations/             SQL schema, RLS policies, recurrence engine, account deletion RPC
.github/workflows/        GitHub Actions deploy workflow
```

## Getting started

### 1. Create a Supabase project

Create a project at [supabase.com](https://supabase.com), then run the SQL migrations in
`supabase/migrations/` against it, in order — either via the Supabase SQL editor (paste
each file's contents and run) or with the Supabase CLI:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

This creates all tables, indexes, RLS policies, the `profiles` auto-provisioning
trigger, the recurring-task trigger, and the `delete_own_account` RPC used by the
Settings page.

In the Supabase dashboard, under **Authentication → URL Configuration**, add your local
dev URL (e.g. `http://localhost:5173/kanban-simple/`) and your GitHub Pages URL (e.g.
`https://<user>.github.io/kanban-simple/`) as allowed redirect URLs — these are used for
email verification and password reset links.

### 2. Configure environment variables

```bash
cp .env.example .env.local
```

Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from your Supabase project's
**Settings → API** page.

### 3. Install and run

```bash
npm install
npm run dev
```

The app runs at `http://localhost:5173/kanban-simple/` (the `/kanban-simple/` base path
matches the production GitHub Pages path — see below).

### 4. Build

```bash
npm run build
npm run preview
```

## Deployment (GitHub Pages)

This repo ships a GitHub Actions workflow (`.github/workflows/deploy.yml`) that builds
and deploys the app to GitHub Pages on every push to `main`.

1. In your repository, go to **Settings → Pages** and set **Source** to
   **GitHub Actions**.
2. Add two repository secrets under **Settings → Secrets and variables → Actions**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Push to `main`. The workflow installs dependencies, lints, builds with
   `VITE_BASE_PATH` set to `/<repo-name>/`, and deploys the `dist/` output.

Because the Supabase anon key is designed to be public (RLS enforces access control —
see below), it is safe to bake it into the static client bundle.

### Base path

Vite's `base` is read from `VITE_BASE_PATH` (see `vite.config.ts`), defaulting to
`/kanban-simple/`. If you rename the repository or deploy under a different path,
override `VITE_BASE_PATH` (as a build-time env var, or by editing the default in
`vite.config.ts`) to match.

### SPA routing on GitHub Pages

GitHub Pages serves static files only, so deep links (e.g. `/board/<id>`) 404 on a
hard refresh. This is solved with the standard [spa-github-pages](https://github.com/rafgraph/spa-github-pages)
technique:

- `public/404.html` encodes the requested path into a query string and redirects to the
  app's root.
- An inline script in `index.html` decodes that query string back into the real URL via
  `history.replaceState` before React Router mounts, so the correct route renders.

## Database schema & Row Level Security

Tables: `profiles`, `projects`, `columns`, `tasks`, `subtasks`, `tags`, `task_tags`,
`activity_log`, plus `task_shares` and `task_share_placements` for
[task sharing](#task-sharing). Every table has a UUID primary key, `created_at`/`updated_at`
timestamps (auto-maintained by a trigger), foreign keys with `on delete cascade`, and
indexes on the columns used for lookups and ordering.

Row Level Security is enabled on every table with policies of the form
`auth.uid() = user_id`, so a user can only ever read or write their own rows (the one
exception: tasks someone explicitly shared with them, see [Task sharing](#task-sharing)) — this is
enforced in Postgres, not just in the client. `user_id` is denormalized onto every
table (rather than requiring joins in RLS policies) for simpler policies and faster
queries.

## Recurring tasks

Recurrence (`none` / `daily` / `weekly` / `monthly` / `custom`) is stored directly on
the `tasks` row. A Postgres trigger (`spawn_recurring_task`, in
`supabase/migrations/20260703000000_initial_schema.sql`) fires whenever a recurring
task's `completed_at` transitions from `null` to a timestamp: it leaves the completed
task untouched (so completion history is retained) and inserts a new task in the same
column with `start_date`/`due_date` shifted forward, linked back to the original via
`recurrence_parent_id`. The new occurrence carries over the task's tags and subtasks
(subtasks reset to incomplete); only the `start_date`/`due_date` shift forward and
`completed_at` is cleared. The tag/subtask copy was added in
`supabase/migrations/20260708000000_recurring_task_copy_tags.sql`.

The next occurrence normally follows the original schedule (due date + 1 day / 7 days /
1 month, or the next cron match). If a task is completed **after** its due date, the
next due date is counted from the completion day instead, so finishing a long-overdue
task doesn't create another occurrence that is already overdue
(`supabase/migrations/20261121120000_recurring_reschedule_from_completion.sql`).

This is intentionally implemented as a lightweight, synchronous SQL trigger rather than
a scheduled job, so it works with zero infrastructure beyond the database. The `custom`
recurrence type stores a cron expression on the task but currently falls back to a
daily shift — the schema and trigger are structured so this logic can be lifted into a
Supabase Edge Function or `pg_cron` job later (for real cron parsing, look-ahead
generation, etc.) without changing the table structure.

## Notes

Notes are personal (not tied to a project) and written in GitHub-flavoured markdown:
headings, lists, task lists, tables, code, quotes and links. Raw HTML is shown as text,
never rendered.

- **Grouping.** A `[[Title]]` link on a note's **first line** files it under that note,
  so the panel shows a folder tree. Links further down (`[[Title]]`, `[[Title|shown
  text]]`, `[[Title#Heading]]`) are plain cross-references, so a parent can mention its
  sub-notes without being filed under them. Clicking a link opens the note, or creates
  it if it doesn't exist yet; notes that link to a missing parent are grouped under a
  dashed "ghost" folder you can click to create. "New sub-note" pre-fills the parent
  link, and typing `[[` in the editor suggests titles.
- **Editing.** Opening a note shows an editor pane beside the tree (desktop), in place
  of it with a back button (tablet), or full-screen (phone). Edit / Preview toggle, save
  with the button or Ctrl/⌘+S. Unsaved edits are kept as drafts (marked with a dot in
  the tree) when switching notes or reloading, until saved or discarded.
- **Renaming** a note rewrites every `[[link]]` to it in your other notes, so the tree
  stays intact, and renames the task/subtasks made from it unless their titles were
  edited by hand.
- **Convert to task.** From a note's menu, pick a project and column: the note becomes
  a task and each sub-note a subtask (optionally including nested sub-notes). The task
  card shows a notebook icon that opens the note; the task dialog shows the note inline
  and each linked subtask links to its sub-note. The note shows its linked task (click to
  open it on its board), and "Update task" adds subtasks for sub-notes created since.
  Deleting a note keeps its tasks, just unlinked.

Schema, rename propagation and the conversion RPCs are in
`supabase/migrations/20261122120000_notes.sql`; link parsing and the tree are in
`src/features/notes/wikilinks.ts`.

## Task sharing

A shared task is still **one** `tasks` row owned by its creator, so there is nothing to
keep in sync: everyone reads and writes the same row. Two tables hold what differs per
person (`supabase/migrations/20261202120000_task_sharing.sql`):

- `task_shares` — the creator's side: "task X is shared with this email". Only the
  creator can read or delete these rows; they're created only by the `share_task` RPC.
- `task_share_placements` — each recipient's side: their own project, column, position
  and archived state for the task. `column_id` null means it's in their inbox (a new
  share, or one whose column/project they deleted). Only that recipient can read it,
  and column privileges let them change just `column_id`, `position` and `is_archived`.

Security model, enforced in Postgres:

- **RLS** gives a recipient `SELECT`/`UPDATE` on a task only through their placement.
  A trigger (`guard_shared_task_update`) stops anyone but the owner changing the owner's
  placement and structural fields (project, column, position, archived, note link,
  recurrence, owner). Only the owner can delete. Recipients can't re-share.
- **Subtasks** are readable and editable by anyone on the task, and always owned by the
  task's creator (a trigger sets `user_id`), so the creator keeps everything when they
  unshare. Tags and note links stay personal.
- **No account lookup.** `share_task` replies the same way whether or not the email has
  an account, and the creator only ever sees the email they typed (recipient ids live in
  the placements table, which they can't read), so sharing can't be used to find out who
  is registered. A share to an unregistered or unconfirmed email waits and is claimed
  when someone confirms that address. Sharing is limited to 50 per user per hour and 20
  people per task, and repeating tasks can't be shared (the next occurrence would be a
  new task the recipients don't have).
- **Unsharing** deletes the `task_shares` row; the recipient's placement and their tag
  links on the task go with it, and access ends immediately. A recipient who declines or
  removes the task deletes their placement, which also removes the share row so the
  creator can share it again.

Live updates: the client subscribes (Supabase Realtime, RLS-filtered) to `UPDATE`s of the
shared tasks it's part of, filtered by id, and to its own placements. Subtask changes
touch their task's `updated_at`, so they arrive through the same subscription. Boards
also refresh normally on navigation, so a dropped socket only delays updates.

## Help page screenshots

The how-to guide (`src/pages/Help.tsx`) uses screenshots in `public/help/`. They are taken
from the real app running against in-memory demo data, so no Supabase project is needed:

```bash
npx vite --config scripts/help/vite.config.ts   # app + mock data on port 5199
node scripts/help/capture.cjs                   # in another terminal; or pass names to redo some
```

The mock client and demo data are in `scripts/help/`; they are never part of the real build.
Capturing needs Playwright with Chromium installed.

## Account deletion

Deleting all of a user's app data (projects, columns, tasks, subtasks, tags,
activity log) happens automatically via cascading foreign keys once their `profiles`
row is removed. Deleting the underlying Supabase Auth user requires elevated
privileges; this is handled by the `delete_own_account()` Postgres function
(`supabase/migrations/20260703000001_delete_account_rpc.sql`), a `security definer`
function that the Settings page calls via `supabase.rpc('delete_own_account')`. See the
comments in that migration if you're running against a self-hosted Supabase stack where
the `postgres` role may not have the same rights over the `auth` schema.

## Known simplifications

Built to be a solid, extensible foundation rather than to exhaustively gold-plate every
edge case:

- Custom cron recurrence is stored and displayed, but the automatic engine currently
  treats it the same as daily — full cron parsing is left for a future Edge Function.
- Task ordering/positions are recomputed among the currently *visible* (filtered) tasks
  when reordering; tasks hidden by an active filter keep their previous position value
  and may need a manual nudge to their exact order after filters are cleared.
- Large boards (many hundreds of tasks per column) are not virtualized; TanStack Query's
  caching and Vite's code-splitting keep the app fast for typical project sizes.

## Roadmap-ready architecture

The schema and client structure were designed so the following can be layered on
without a rewrite: teams/organisations, shared projects, real-time collaboration
(Supabase Realtime is a drop-in for the existing tables), comments, file attachments
(Supabase Storage bucket already referenced in `.env.example`), calendar/timeline
views, notifications, time tracking, an AI assistant, Edge Functions, and PWA/offline
support.

## Scripts

| Command          | Description                          |
| ---------------- | ------------------------------------- |
| `npm run dev`     | Start the Vite dev server             |
| `npm run build`   | Type-check and build for production   |
| `npm run preview` | Preview the production build locally  |
| `npm run lint`    | Run ESLint                            |
| `npm run format`  | Format the codebase with Prettier     |
