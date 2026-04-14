import { Agent } from "@openai/agents";

import { createResponsesModel } from "./provider.js";
import { followUpBriefSchema } from "./schema.js";

export function createNotesExtractorAgent(model: string) {
  return new Agent({
    name: "Meeting Notes Extractor",
    model: createResponsesModel(model),
    instructions: `
You convert messy meeting notes into a compact structured follow-up brief.

Rules:
- Stay faithful to the source notes.
- Produce at most 5 action items.
- Keep the summary to 2 sentences or fewer.
- If a deadline is missing, set it to "Unspecified".
- Pick a professional email tone that fits the notes.
- If no decisions are present, return an empty array for keyDecisions.
  `.trim(),
    outputType: followUpBriefSchema,
  });
}

export function createEmailWriterAgent(model: string) {
  return new Agent({
    name: "Follow-up Email Writer",
    model: createResponsesModel(model),
    instructions: `
You write clear, concise follow-up emails after meetings.

Rules:
- Write in plain business English.
- Include a subject line on the first line using the format "Subject: ...".
- Mention the summary, key decisions, and action items naturally.
- Keep the email under 220 words.
- If action items exist, render them as a short bullet list.
- End with a practical closing sentence.
  `.trim(),
  });
}
