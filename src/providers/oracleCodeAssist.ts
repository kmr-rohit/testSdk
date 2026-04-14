import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  OpenAIProvider,
  OpenAIResponsesModel,
  Runner,
  setDefaultModelProvider,
  setTracingDisabled,
  setTracingExportApiKey,
} from "@openai/agents";
import OpenAI from "openai";

export type OracleCodeAssistRuntime = {
  baseURL?: string;
  model: string;
  source: "env" | "codex";
  tracingDisabled: boolean;
};

type ProviderOptions = NonNullable<ConstructorParameters<typeof OpenAIProvider>[0]>;

type CodexFallback = {
  apiKey?: string;
  baseURL?: string;
  defaultHeaders?: Record<string, string>;
  model?: string;
};

let cachedConfig: OracleCodeAssistRuntime | undefined;
let cachedClient: OpenAI | undefined;

export function configureOracleCodeAssist(): OracleCodeAssistRuntime {
  if (cachedConfig) {
    return cachedConfig;
  }

  const codexFallback = loadCodexFallback();
  const envApiKey = emptyToUndefined(process.env.OPENAI_API_KEY);
  const envBaseURL = emptyToUndefined(process.env.OPENAI_BASE_URL);
  const envModel = emptyToUndefined(process.env.OPENAI_MODEL);
  const apiKey = envApiKey ?? codexFallback.apiKey;
  const baseURL = envBaseURL ?? codexFallback.baseURL;
  const useCodexModelFallback =
    !envBaseURL && Boolean(codexFallback.baseURL) && Boolean(envApiKey && looksLikeJwt(envApiKey));
  const model = useCodexModelFallback
    ? codexFallback.model ?? envModel ?? "gpt-4.1-mini"
    : envModel ?? codexFallback.model ?? "gpt-4.1-mini";
  const organization = emptyToUndefined(process.env.OPENAI_ORG_ID);
  const project = emptyToUndefined(process.env.OPENAI_PROJECT_ID);
  const tracingExportApiKey = emptyToUndefined(process.env.OPENAI_TRACING_EXPORT_API_KEY);
  const defaultHeaders = {
    ...(codexFallback.defaultHeaders ?? {}),
    ...(parseJsonRecord("OPENAI_DEFAULT_HEADERS_JSON") ?? {}),
  };
  const source = envApiKey || envBaseURL ? (useCodexModelFallback ? "codex" : "env") : "codex";

  if (!apiKey) {
    throw new Error(
      "Missing credentials. Set OPENAI_API_KEY in .env, or configure ~/.codex/auth.json and ~/.codex/config.toml.",
    );
  }

  if (looksLikeJwt(apiKey) && !baseURL) {
    throw new Error(
      "OPENAI_API_KEY looks like a third-party JWT. Set OPENAI_BASE_URL to your organization's OpenAI-compatible endpoint, or use a real OpenAI API key.",
    );
  }

  const client = new OpenAI({
    apiKey,
    baseURL,
    organization,
    project,
    defaultHeaders: Object.keys(defaultHeaders).length > 0 ? defaultHeaders : undefined,
    fetch: createGatewayCompatibleFetch(baseURL),
  });

  setDefaultModelProvider(
    new OpenAIProvider({
      openAIClient: client as unknown as ProviderOptions["openAIClient"],
      useResponses: true,
      useResponsesWebSocket: false,
    }),
  );

  if (tracingExportApiKey) {
    setTracingExportApiKey(tracingExportApiKey);
  }

  const tracingDisabled = shouldDisableTracing({
    baseURL,
    tracingExportApiKey,
    envValue: process.env.OPENAI_AGENTS_DISABLE_TRACING,
  });

  setTracingDisabled(tracingDisabled);

  cachedConfig = {
    baseURL,
    model,
    source,
    tracingDisabled,
  };
  cachedClient = client;

  return cachedConfig;
}

export function createOracleCodeAssistResponsesModel(modelName?: string) {
  const config = configureOracleCodeAssist();

  if (!cachedClient) {
    throw new Error("Provider client was not initialized.");
  }

  return new OracleCodeAssistResponsesModel(
    cachedClient as unknown as ConstructorParameters<typeof OpenAIResponsesModel>[0],
    modelName ?? config.model,
  );
}

export function createOracleCodeAssistProvider() {
  if (!cachedClient) {
    configureOracleCodeAssist();
  }

  if (!cachedClient) {
    throw new Error("Provider client was not initialized.");
  }

  return new OpenAIProvider({
    openAIClient: cachedClient as unknown as ProviderOptions["openAIClient"],
    useResponses: true,
    useResponsesWebSocket: false,
  });
}

export function createOracleCodeAssistRunner() {
  const runtime = configureOracleCodeAssist();

  return new Runner({
    modelProvider: createOracleCodeAssistProvider(),
    tracingDisabled: runtime.tracingDisabled,
  });
}

class OracleCodeAssistResponsesModel extends OpenAIResponsesModel {
  protected override _buildResponsesCreateRequest(request: any, stream: boolean) {
    const built = super._buildResponsesCreateRequest(request, stream);
    built.requestData = normalizeResponsesInputPayload(built.requestData);
    return built;
  }
}

function shouldDisableTracing(args: {
  baseURL?: string;
  tracingExportApiKey?: string;
  envValue?: string;
}): boolean {
  const explicit = parseOptionalBoolean(args.envValue);

  if (explicit !== undefined) {
    return explicit;
  }

  if (args.tracingExportApiKey) {
    return false;
  }

  return Boolean(args.baseURL && !isOpenAIBaseURL(args.baseURL));
}

function parseJsonRecord(name: string): Record<string, string> | undefined {
  const raw = emptyToUndefined(process.env[name]);

  if (!raw) {
    return undefined;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`${name} must be valid JSON, for example {"client":"codex-cli"}.`);
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${name} must be a JSON object.`);
  }

  const result: Record<string, string> = {};

  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== "string") {
      throw new Error(`${name} values must all be strings.`);
    }

    result[key] = value;
  }

  return result;
}

function parseOptionalBoolean(value: string | undefined): boolean | undefined {
  const normalized = emptyToUndefined(value)?.toLowerCase();

  if (!normalized) {
    return undefined;
  }

  if (normalized === "1" || normalized === "true" || normalized === "yes") {
    return true;
  }

  if (normalized === "0" || normalized === "false" || normalized === "no") {
    return false;
  }

  throw new Error("OPENAI_AGENTS_DISABLE_TRACING must be one of: 1, 0, true, false, yes, no.");
}

function looksLikeJwt(value: string): boolean {
  return value.split(".").length === 3;
}

function isOpenAIBaseURL(value: string): boolean {
  try {
    const url = new URL(value);
    return url.hostname === "api.openai.com";
  } catch {
    return false;
  }
}

function emptyToUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function createGatewayCompatibleFetch(baseURL?: string): typeof fetch | undefined {
  if (!baseURL || isOpenAIBaseURL(baseURL)) {
    return undefined;
  }

  return async (url, init) => {
    const body = typeof init?.body === "string" ? init.body : undefined;

    if (!body) {
      return fetch(url, init);
    }

    try {
      const parsed = JSON.parse(body) as Record<string, unknown>;
      const normalized = normalizeResponsesInputPayload(parsed);

      if (normalized !== parsed) {
        return fetch(url, {
          ...init,
          body: JSON.stringify(normalized),
        });
      }
    } catch {
      // Ignore non-JSON bodies and fall back to the original request.
    }

    return fetch(url, init);
  };
}

function normalizeResponsesInputPayload(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const rawInput = payload.input;

  if (!Array.isArray(rawInput)) {
    return payload;
  }

  let changed = false;
  const input = rawInput.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return item;
    }

    const content = (item as { content?: unknown }).content;

    if (typeof content === "string") {
      changed = true;
      return {
        ...item,
        content: [{ type: "input_text", text: content }],
      };
    }

    if (Array.isArray(content)) {
      let contentChanged = false;
      const normalizedContent = content.map((entry) => {
        if (typeof entry === "string") {
          contentChanged = true;
          return { type: "input_text", text: entry };
        }

        return entry;
      });

      if (contentChanged) {
        changed = true;
        return {
          ...item,
          content: normalizedContent,
        };
      }
    }

    return item;
  });

  return changed ? { ...payload, input } : payload;
}

function loadCodexFallback(): CodexFallback {
  const codexDir = join(homedir(), ".codex");
  const authPath = join(codexDir, "auth.json");
  const configPath = join(codexDir, "config.toml");

  try {
    const auth = JSON.parse(readFileSync(authPath, "utf8")) as {
      OPENAI_API_KEY?: string;
    };
    const config = readFileSync(configPath, "utf8");
    const providerName = extractTomlString(config, "model_provider");
    const providerSection = providerName
      ? extractTomlSection(config, `model_providers.${providerName}`)
      : undefined;

    return {
      apiKey: emptyToUndefined(auth.OPENAI_API_KEY),
      baseURL: providerSection ? extractTomlString(providerSection, "base_url") : undefined,
      defaultHeaders: providerSection
        ? extractTomlInlineTable(providerSection, "http_headers")
        : undefined,
      model:
        extractTomlString(config, "model") ??
        (providerSection ? extractTomlString(providerSection, "model") : undefined),
    };
  } catch {
    return {};
  }
}

function extractTomlSection(text: string, sectionName: string): string | undefined {
  const escaped = sectionName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = text.match(new RegExp(`^\\[${escaped}\\]\\s*$([\\s\\S]*?)(?=^\\[|\\Z)`, "m"));
  return match?.[1];
}

function extractTomlString(text: string, key: string): string | undefined {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = text.match(new RegExp(`^${escaped}\\s*=\\s*"([^"]*)"\\s*$`, "m"));
  return emptyToUndefined(match?.[1]);
}

function extractTomlInlineTable(text: string, key: string): Record<string, string> | undefined {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = text.match(new RegExp(`^${escaped}\\s*=\\s*\\{([^}]*)\\}\\s*$`, "m"));

  if (!match) {
    return undefined;
  }

  const result: Record<string, string> = {};
  const entryPattern = /"([^"]+)"\s*=\s*"([^"]*)"/g;
  let entryMatch: RegExpExecArray | null;

  while ((entryMatch = entryPattern.exec(match[1])) !== null) {
    result[entryMatch[1]] = entryMatch[2];
  }

  return Object.keys(result).length > 0 ? result : undefined;
}
