# Oracle Code Assist Adapter

The reusable gateway integration lives in:

- `src/providers/oracleCodeAssist.ts`

That file is the part you can copy into another OpenAI Agents SDK project.

## Public API

```ts
import {
  configureOracleCodeAssist,
  createOracleCodeAssistProvider,
  createOracleCodeAssistRunner,
  createOracleCodeAssistResponsesModel,
} from "./providers/oracleCodeAssist.js";
```

## Integration modes

This adapter supports the same three integration styles you would use in the Python models guide.

### 1. Global default provider

Use this when Oracle Code Assist should be the default provider for the whole process.

```ts
const runtime = configureOracleCodeAssist();
console.log(runtime.model);
```

That configures the default model provider, tracing behavior, base URL, and headers.

### 2. Per-run provider via `Runner`

Use this when only one workflow should run against Oracle Code Assist.

```ts
const runner = createOracleCodeAssistRunner();
const result = await runner.run(agent, "Hello", { stream: true });
await result.completed;
console.log(result.finalOutput);
```

If you want more control, you can also build the runner manually:

```ts
const runtime = configureOracleCodeAssist();
const runner = new Runner({
  modelProvider: createOracleCodeAssistProvider(),
  tracingDisabled: runtime.tracingDisabled,
});
```

## Building workflows with `Runner`

Use `Runner` when you want one place to hold workflow-wide configuration such as:

- the Oracle Code Assist provider
- tracing behavior
- model overrides
- sessions
- guardrails

For this gateway, always call the runner with `stream: true`.

### Minimal runner example

```ts
import { Agent } from "@openai/agents";
import { createOracleCodeAssistRunner } from "./providers/oracleCodeAssist.js";

const runner = createOracleCodeAssistRunner();

const planner = new Agent({
  name: "Planner",
  instructions: "Summarize the input in 2 bullet points.",
});

const result = await runner.run(planner, "Project kickoff meeting notes...", {
  stream: true,
  maxTurns: 4,
});

await result.completed;
console.log(result.finalOutput);
```

Runnable project example:

- `src/examples/runnerWorkflow.ts`
- `npm run runner-demo`

### Multi-step workflow example

This keeps one shared runner and uses it across multiple agents in the same workflow.

```ts
import { Agent } from "@openai/agents";
import { z } from "zod";
import { createOracleCodeAssistRunner } from "./providers/oracleCodeAssist.js";

const runner = createOracleCodeAssistRunner();

const briefSchema = z.object({
  summary: z.string(),
  actionItems: z.array(z.string()),
});

const extractor = new Agent({
  name: "Extractor",
  instructions: "Extract a short summary and action items from the notes.",
  outputType: briefSchema,
});

const writer = new Agent({
  name: "Writer",
  instructions: "Write a concise follow-up email from the structured brief.",
});

const first = await runner.run(extractor, rawMeetingNotes, {
  stream: true,
  maxTurns: 6,
});

await first.completed;

if (!first.finalOutput) {
  throw new Error("Extractor did not return structured output.");
}

const second = await runner.run(
  writer,
  `Summary: ${first.finalOutput.summary}\nAction items: ${first.finalOutput.actionItems.join(", ")}`,
  { stream: true, maxTurns: 6 },
);

await second.completed;

console.log(second.finalOutput);
```

### When to use `Runner` vs direct `run()`

- Use `Runner` when you want to reuse the same Oracle provider across many agent runs.
- Use `Runner` when one workflow should carry shared settings such as tracing or guardrails.
- Use direct `run()` when you only need a quick one-off call and the default provider is already configured.

### 3. Per-agent model

Use this when a specific agent should be pinned to the Oracle Code Assist model.

```ts
const runtime = configureOracleCodeAssist();

const agent = new Agent({
  name: "Assistant",
  model: createOracleCodeAssistResponsesModel(runtime.model),
  instructions: "You are helpful.",
});

const result = await run(agent, "Hello", { stream: true });
await result.completed;
console.log(result.finalOutput);
```

## What it handles

- `OPENAI_API_KEY` or `~/.codex/auth.json`
- `OPENAI_BASE_URL` or `~/.codex/config.toml`
- custom gateway headers
- tracing defaults for non-OpenAI endpoints
- Oracle Code Assist Responses compatibility quirks
- streamed run requirement for this gateway

## Sharing guidance

- Keep the adapter isolated in `src/providers/oracleCodeAssist.ts`.
- Let each project define its own agents and orchestration separately.
- Document that Oracle Code Assist should be called with `stream: true`.
- Expect model IDs to be gateway-specific.
- Prefer `createOracleCodeAssistProvider()` and `createOracleCodeAssistResponsesModel()` as the public API surface.
