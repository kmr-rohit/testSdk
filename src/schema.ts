import { z } from "zod";

export const actionItemSchema = z.object({
  owner: z.string().describe("Person responsible for the task."),
  task: z.string().describe("Concrete next step or deliverable."),
  deadline: z
    .string()
    .describe('Use a real date when present, otherwise "Unspecified".'),
  priority: z.enum(["low", "medium", "high"]),
});

export const followUpBriefSchema = z.object({
  meetingTitle: z.string(),
  summary: z
    .string()
    .describe("A concise 1-2 sentence summary of the meeting."),
  keyDecisions: z.array(z.string()).describe("Important decisions made."),
  actionItems: z.array(actionItemSchema).describe("Concrete next steps."),
  tone: z.string().describe("Recommended tone for the email."),
  subjectLine: z.string().describe("Suggested subject line."),
});

export type FollowUpBrief = z.infer<typeof followUpBriefSchema>;
