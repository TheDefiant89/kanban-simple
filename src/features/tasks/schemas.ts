import { z } from "zod";
import { isValidCronExpression } from "@/lib/cron";

/** Task title rule, shared by the task dialog and the board's quick-add. */
export const taskTitleSchema = z
  .string()
  .trim()
  .min(1, "Title is required")
  .max(200, "Keep it under 200 characters");

export const taskFormSchema = z
  .object({
    title: taskTitleSchema,
    description: z.string().trim().max(5000).optional(),
    columnId: z.string().min(1, "Column is required"),
    priority: z.enum(["low", "medium", "high", "critical"]),
    startDate: z.string().optional().or(z.literal("")),
    dueDate: z.string().optional().or(z.literal("")),
    completedDate: z.string().optional().or(z.literal("")),
    recurrenceType: z.enum(["none", "daily", "weekly", "monthly", "custom"]),
    recurrenceCron: z.string().optional().or(z.literal("")),
    /** Weekly only: "" = every 7 days, "0".."6" = that weekday (0 = Sunday). */
    recurrenceWeekday: z.enum(["", "0", "1", "2", "3", "4", "5", "6"]),
  })
  .refine((data) => !data.startDate || !data.dueDate || data.startDate <= data.dueDate, {
    message: "Due date must be on or after the start date",
    path: ["dueDate"],
  })
  .refine((data) => data.recurrenceType !== "custom" || !!data.recurrenceCron?.trim(), {
    message: "Enter a cron expression for custom recurrence",
    path: ["recurrenceCron"],
  })
  .refine(
    (data) =>
      data.recurrenceType !== "custom" ||
      !data.recurrenceCron?.trim() ||
      isValidCronExpression(data.recurrenceCron),
    {
      message: "Enter a valid 5-field cron expression, e.g. 0 0 1 */3 *",
      path: ["recurrenceCron"],
    }
  );

export type TaskFormInput = z.infer<typeof taskFormSchema>;
