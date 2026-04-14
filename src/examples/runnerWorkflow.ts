import "dotenv/config";

import { Agent } from "@openai/agents";

import {
  configureOracleCodeAssist,
  createOracleCodeAssistRunner,
} from "../providers/oracleCodeAssist.js";
import { followUpBriefSchema } from "../schema.js";

const sampleNotes = `
Meeting: Q2 launch sync

- Sarah confirmed the beta will open on May 12.
- Marketing wants the launch email draft by Friday.
- Dev team still needs final screenshots from design.
- Arjun will send the updated pricing table tomorrow.
- We agreed to keep the first release limited to US and Canada.
- Tone for external communication should feel confident but not overhyped.
`.trim();

async function main() {
  const runtime = configureOracleCodeAssist();
  const runner = createOracleCodeAssistRunner();

  const args = process.argv.slice(2);
  const useSample = args.includes("--sample") || args.length === 0;
  const rawNotes = useSample ? sampleNotes : args.join(" ").trim();

  if (!rawNotes) {
    throw new Error("Provide raw meeting notes as an argument or run with --sample.");
  }

  const extractor = new Agent({
    name: "Meeting Brief Extractor",
    model: runtime.model,
    instructions: `
Extract a structured follow-up brief from meeting notes.

Rules:
- Keep the summary to 2 sentences or fewer.
- Return up to 5 action items.
- If a deadline is missing, use "Unspecified".
    `.trim(),
    outputType: followUpBriefSchema,
  });

  const writer = new Agent({
    name: "Email Draft Writer",
    model: runtime.model,
    instructions: `
Write a concise follow-up email from a structured brief.

Rules:
- Put the subject on the first line using "Subject: ...".
- Mention the summary, decisions, and action items.
- Keep the email under 220 words.
    `.trim(),
  });

  const first = await runner.run(extractor, rawNotes, {
    stream: true,
    maxTurns: 6,
  });
  await first.completed;

  if (!first.finalOutput) {
    throw new Error("Extractor did not return structured output.");
  }

  const brief = first.finalOutput;
  const secondPrompt = [
    `Meeting title: ${brief.meetingTitle}`,
    `Tone: ${brief.tone}`,
    `Suggested subject: ${brief.subjectLine}`,
    `Summary: ${brief.summary}`,
    `Key decisions: ${
      brief.keyDecisions.length > 0 ? brief.keyDecisions.join("; ") : "None recorded"
    }`,
    `Action items: ${
      brief.actionItems.length > 0
        ? brief.actionItems
            .map(
              (item) =>
                `${item.owner} - ${item.task} - deadline: ${item.deadline} - priority: ${item.priority}`,
            )
            .join("; ")
        : "None recorded"
    }`,
  ].join("\n");

  const second = await runner.run(writer, secondPrompt, {
    stream: true,
    maxTurns: 6,
  });
  await second.completed;

  if (!second.finalOutput) {
    throw new Error("Writer did not return an email draft.");
  }

  console.log(`Config source: ${runtime.source}`);
  console.log(`Endpoint: ${runtime.baseURL ?? "https://api.openai.com/v1"}`);
  console.log(`Tracing: ${runtime.tracingDisabled ? "disabled" : "enabled"}`);
  console.log(`Model: ${runtime.model}`);
  console.log("\n=== Runner Step 1: Structured Brief ===");
  console.log(JSON.stringify(brief, null, 2));
  console.log("\n=== Runner Step 2: Follow-up Email ===\n");
  console.log(second.finalOutput);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Error: ${message}`);
  process.exitCode = 1;
});
