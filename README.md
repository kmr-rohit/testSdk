# Two-Agent Orchestration Sample

This project shows a simple multi-agent workflow using the OpenAI Agents SDK.

Use case:
- Agent 1 reads messy meeting notes and extracts a structured follow-up brief.
- Agent 2 turns that brief into a polished follow-up email.

## Project structure

- `src/providers/oracleCodeAssist.ts`: reusable Oracle Code Assist adapter for the Agents SDK.
- `src/provider.ts`: thin facade used by this sample.
- `src/agents.ts`: defines the two specialized agents.
- `src/schema.ts`: shared Zod schema for the extractor agent output.
- `src/orchestrator.ts`: code-driven orchestration between the two agents.
- `src/index.ts`: CLI entry point with a sample notes payload.
- `docs/oracle-code-assist-adapter.md`: notes for reusing the adapter in other projects.

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create your environment file:

```bash
cp .env.example .env
```

3. Add your OpenAI API key to `.env`.

You can also skip `.env` completely. If `OPENAI_API_KEY` is not set, the sample will fall back to:

- `~/.codex/auth.json` for the credential
- `~/.codex/config.toml` for `model_provider`, `base_url`, `http_headers`, and `model`

If you are using an OpenAI-compatible organizational gateway instead of the public OpenAI endpoint, also set:

```env
OPENAI_BASE_URL=https://your-gateway.example.com/v1
OPENAI_DEFAULT_HEADERS_JSON={"client":"codex-cli","client-version":"0"}
OPENAI_MODEL=gpt5
```

The sample configures the Agents SDK with a reusable Oracle Code Assist adapter, so it can target any endpoint that is compatible with the OpenAI client and the Responses API.

If your gateway key is not a real OpenAI key, tracing export is disabled automatically when `OPENAI_BASE_URL` points away from `api.openai.com`. To keep tracing enabled, provide a separate real OpenAI key in `OPENAI_TRACING_EXPORT_API_KEY`.

The adapter now exposes three integration styles:

- `configureOracleCodeAssist()`: set Oracle Code Assist as the default provider for the process
- `createOracleCodeAssistProvider()`: inject Oracle Code Assist as a per-run provider
- `createOracleCodeAssistResponsesModel()`: pin a specific agent to an Oracle-backed model

## Run the demo

Use the built-in sample notes:

```bash
npm run demo
```

Or pass your own raw notes directly:

```bash
npm start -- "Meeting: vendor sync. Mia owns contract review. Send revision by April 18."
```

## What this demonstrates

- Two specialized agents with separate responsibilities.
- Structured output from the first agent using Zod.
- Explicit orchestration in application code rather than a monolithic prompt.
- A reusable Oracle Code Assist adapter for a custom OpenAI-compatible endpoint.
- A small, runnable CLI you can extend into a larger workflow.

## Reusing the adapter

If you want to share the gateway integration with other repos, copy:

- `src/providers/oracleCodeAssist.ts`

Then follow:

- `docs/oracle-code-assist-adapter.md`

That keeps provider-specific logic isolated from your actual agents and workflows.
