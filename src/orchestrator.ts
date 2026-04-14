import { run } from "@openai/agents";

import { createEmailWriterAgent, createNotesExtractorAgent } from "./agents.js";
import { configureProvider } from "./provider.js";
import type { FollowUpBrief } from "./schema.js";

export async function buildFollowUpEmail(rawNotes: string): Promise<{
  brief: FollowUpBrief;
  email: string;
  model: string;
}> {
  const model = configureProvider().model;
  const extractorAgent = createNotesExtractorAgent(model);
  const writerAgent = createEmailWriterAgent(model);

  const extractorResult = await run(extractorAgent, rawNotes, { stream: true });
  await extractorResult.completed;
  const brief = extractorResult.finalOutput;

  if (!brief) {
    throw new Error("The extractor agent did not return a structured brief.");
  }

  const writerPrompt = createWriterPrompt(brief);
  const writerResult = await run(writerAgent, writerPrompt, { stream: true });
  await writerResult.completed;
  const email = writerResult.finalOutput;

  if (!email) {
    throw new Error("The writer agent did not return an email draft.");
  }

  return {
    brief,
    email,
    model,
  };
}

function createWriterPrompt(brief: FollowUpBrief): string {
  const decisions =
    brief.keyDecisions.length > 0
      ? brief.keyDecisions.map((item, index) => `${index + 1}. ${item}`).join("\n")
      : "None recorded.";

  const actions =
    brief.actionItems.length > 0
      ? brief.actionItems
          .map(
            (item, index) =>
              `${index + 1}. ${item.task} | Owner: ${item.owner} | Deadline: ${item.deadline} | Priority: ${item.priority}`,
          )
          .join("\n")
      : "No action items recorded.";

  return `
Draft a follow-up email from this structured meeting brief.

Meeting title: ${brief.meetingTitle}
Recommended tone: ${brief.tone}
Suggested subject line: ${brief.subjectLine}

Summary:
${brief.summary}

Key decisions:
${decisions}

Action items:
${actions}
  `.trim();
}
