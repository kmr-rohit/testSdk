import "dotenv/config";

import { buildFollowUpEmail } from "./orchestrator.js";
import { configureProvider } from "./provider.js";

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
  const runtime = configureProvider();

  const args = process.argv.slice(2);
  const useSample = args.includes("--sample") || args.length === 0;
  const rawNotes = useSample ? sampleNotes : args.join(" ").trim();

  if (!rawNotes) {
    throw new Error("Provide raw meeting notes as an argument or run with --sample.");
  }

  const result = await buildFollowUpEmail(rawNotes);

  console.log(`Config source: ${runtime.source}`);
  console.log(`Endpoint: ${runtime.baseURL ?? "https://api.openai.com/v1"}`);
  console.log(`Tracing: ${runtime.tracingDisabled ? "disabled" : "enabled"}`);
  console.log(`Model: ${result.model}`);
  console.log("\n=== Agent 1: Structured Brief ===");
  console.log(JSON.stringify(result.brief, null, 2));
  console.log("\n=== Agent 2: Follow-up Email ===\n");
  console.log(result.email);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Error: ${message}`);
  process.exitCode = 1;
});
