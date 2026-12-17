import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
  CallToolResultSchema,
  McpError,
  type CallToolResult,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { config, type ReaderConfig } from "../config.js";
import { ReaderError, errorMessage, isReaderError } from "../errors.js";
import { READER_NAME, READER_VERSION } from "../version.js";
import { sha256Json } from "../util/hash.js";
import { isRecord } from "../util/text.js";

export const TESTED_REA_VERSION = "7.1.0";
export const TESTED_REA_COMMIT = "57fb885602b99388366fd3a55d2c0dbf3ac12ac3";

export interface ReaServerIdentity {
  readonly name: string;
  readonly version: string;
  readonly title?: string;
}

export interface ReaCatalog {
  readonly server: ReaServerIdentity;
  readonly protocol_version: string | null;
  readonly tools: readonly Tool[];
  readonly tool_count: number;
  readonly schema_fingerprints: Readonly<Record<string, string>>;
  readonly listed_at: string;
  readonly pages: number;
}

export interface ReaToolError {
  readonly code: string;
  readonly message: string;
  readonly retryable: boolean;
  readonly category?: string;
  readonly remediation?: unknown;
  readonly details?: unknown;
}

export interface ReaCallOutcome {
  readonly tool: string;
  readonly ok: boolean;
  readonly is_error: boolean;
  readonly duration_ms: number;
  readonly evidence: Record<string, unknown> | null;
  readonly text: string;
  readonly error: ReaToolError | null;
}

export interface CallOptions {
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  readonly onProgress?: (update: {
    progress: number;
    total?: number;
    message?: string;
  }) => void;
}

const parseErrorEnvelope = (value: unknown): ReaToolError | null => {
  if (!isRecord(value) || !isRecord(value.error)) return null;
  const error = value.error;
  const code = typeof error.code === "string" ? error.code : "REA_TOOL_ERROR";
  const message =
    typeof error.message === "string" ? error.message : "REA tool returned an error";
  return {
    code,
    message,
    retryable: error.retryable === true,
    category: typeof error.category === "string" ? error.category : undefined,
    remediation: error.remediation,
    details: error.details,
  };
};

const parseJsonText = (text: string): unknown => {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
};

function extractText(content: unknown): string {
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (item): item is { type: "text"; text: string } =>
        isRecord(item) && item.type === "text" && typeof item.text === "string",
    )
    .map((item) => item.text)
    .join("\n");
}

export class ReaMcpClient {
  readonly #config: ReaderConfig;
  #client: Client | null = null;
  #transport: StdioClientTransport | null = null;
  #catalog: ReaCatalog | null = null;
  #connecting: Promise<ReaCatalog> | null = null;
  #closing = false;

  constructor(options: { config?: ReaderConfig } = {}) {
    this.#config = options.config ?? config;
  }

  get config(): ReaderConfig {
    return this.#config;
  }

  get catalog(): ReaCatalog | null {
    return this.#catalog;
  }

  get isConnected(): boolean {
    return this.#client !== null;
  }

  async ensureConnected(): Promise<ReaCatalog> {
    if (this.#catalog !== null) return this.#catalog;
    return this.connect();
  }

  connect(): Promise<ReaCatalog> {
    if (this.#connecting !== null) return this.#connecting;
    this.#connecting = this.#connect().finally(() => {
      this.#connecting = null;
    });
    return this.#connecting;
  }

  async #connect(): Promise<ReaCatalog> {
    if (this.#client !== null && this.#catalog !== null) return this.#catalog;
    this.#closing = false;
    const transport = new StdioClientTransport({
      command: this.#config.reaCommand,
      args: [...this.#config.reaArgs],
      env: { ...this.#config.reaEnv },
      cwd: this.#config.reaCwd ?? undefined,
      stderr: "inherit",
    });
    const client = new Client({ name: READER_NAME, version: READER_VERSION });
    try {
      await client.connect(transport, { timeout: 90_000 });
      const server = client.getServerVersion();
      if (server === undefined) {
        throw new ReaderError(
          "REA_NOT_CONNECTED",
          "REA completed the MCP handshake without reporting server identity.",
          { remediation: "Use a REA MCP server that reports name and version." },
        );
      }
      const tools: Tool[] = [];
      const seen = new Set<string>();
      let cursor: string | undefined;
      let pages = 0;
      do {
        pages += 1;
        if (pages > 50) {
          throw new ReaderError(
            "REA_ANALYSIS_FAILED",
            "REA tools/list pagination exceeded 50 pages; refusing an unbounded catalog.",
          );
        }
        const page = await client.listTools(cursor === undefined ? {} : { cursor });
        for (const tool of page.tools) {
          if (seen.has(tool.name)) {
            throw new ReaderError(
              "REA_TOOL_SCHEMA_CHANGED",
              `REA advertised duplicate tool name ${tool.name}.`,
              { details: { tool: tool.name } },
            );
          }
          seen.add(tool.name);
          tools.push(tool);
        }
        cursor = page.nextCursor;
      } while (cursor !== undefined && cursor !== null);

      const fingerprints: Record<string, string> = {};
      for (const tool of tools) fingerprints[tool.name] = sha256Json(tool.inputSchema);

      const catalog: ReaCatalog = {
        server: {
          name: server.name,
          version: server.version,
          ...(server.title === undefined ? {} : { title: server.title }),
        },
        protocol_version: null,
        tools,
        tool_count: tools.length,
        schema_fingerprints: fingerprints,
        listed_at: new Date().toISOString(),
        pages,
      };
      this.#client = client;
      this.#transport = transport;
      this.#catalog = catalog;
      client.onclose = () => {
        this.#client = null;
        this.#catalog = null;
        this.#transport = null;
      };
      return catalog;
    } catch (error) {
      try {
        await client.close();
      } catch {
        // The failed transport is already unusable.
      }
      if (isReaderError(error)) throw error;
      throw new ReaderError(
        "REA_NOT_CONNECTED",
        `Could not start or query the REA MCP server: ${errorMessage(error)}`,
        {
          details: {
            command: this.#config.reaCommand,
            args: this.#config.reaArgs,
          },
          remediation:
            "Install the pinned rea-agents dependency, or set REA_MCP_COMMAND and REA_MCP_ARGS to a working REA MCP stdio launcher.",
          retryable: true,
          cause: error,
        },
      );
    }
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
    options: CallOptions = {},
  ): Promise<ReaCallOutcome> {
    const started = Date.now();
    let result: CallToolResult;
    try {
      result = await this.callToolRaw(name, args, options);
    } catch (error) {
      if (error instanceof McpError) {
        throw new ReaderError(
          error.code === -32601 ? "REA_REQUIRED_TOOL_MISSING" : "REA_ANALYSIS_FAILED",
          `REA tool ${name} failed: ${error.message}`,
          {
            details: { tool: name, json_rpc_code: error.code, data: error.data },
            retryable: error.code === -32603,
            cause: error,
          },
        );
      }
      throw error;
    }
    const text = extractText(result.content);
    const structured =
      result.structuredContent !== undefined && isRecord(result.structuredContent)
        ? result.structuredContent
        : null;
    const parsedText = structured === null ? parseJsonText(text) : null;
    const evidence =
      structured ?? (isRecord(parsedText) ? parsedText : null);
    const isError = result.isError === true;
    const error =
      isError || (evidence !== null && isRecord(evidence.error))
        ? parseErrorEnvelope(evidence ?? parsedText) ?? {
            code: "REA_ANALYSIS_FAILED",
            message: text.length > 0 ? text : `REA tool ${name} failed`,
            retryable: false,
          }
        : null;
    return {
      tool: name,
      ok: !isError && error === null,
      is_error: isError,
      duration_ms: Date.now() - started,
      evidence,
      text,
      error,
    };
  }

  async callToolRaw(
    name: string,
    args: Record<string, unknown>,
    options: CallOptions = {},
  ): Promise<CallToolResult> {
    await this.ensureConnected();
    const client = this.#client;
    if (client === null) {
      throw new ReaderError(
        "REA_NOT_CONNECTED",
        "The REA MCP connection is not available.",
        { remediation: "Restart the reader or reconnect to REA.", retryable: true },
      );
    }
    try {
      const result = await client.callTool(
        { name, arguments: args },
        CallToolResultSchema,
        {
          signal: options.signal,
          timeout: options.timeoutMs ?? this.#config.reaTimeoutMs,
          resetTimeoutOnProgress: true,
          ...(options.onProgress === undefined
            ? {}
            : { onprogress: options.onProgress }),
        },
      );
      return result as CallToolResult;
    } catch (error) {
      if (isReaderError(error)) throw error;
      if (error instanceof McpError) throw error;
      if (options.signal?.aborted === true) {
        throw new ReaderError(
          "REA_ANALYSIS_FAILED",
          `REA tool ${name} was cancelled.`,
          {
            details: { tool: name, reason: "cancelled" },
            retryable: true,
            cause: error,
          },
        );
      }
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new ReaderError(
          "REA_ANALYSIS_FAILED",
          `REA tool ${name} timed out.`,
          {
            details: { tool: name, reason: "timeout" },
            retryable: true,
            cause: error,
          },
        );
      }
      throw new ReaderError(
        "REA_ANALYSIS_FAILED",
        `REA tool ${name} failed: ${errorMessage(error)}`,
        { details: { tool: name }, retryable: true, cause: error },
      );
    }
  }

  async close(): Promise<void> {
    this.#closing = true;
    const client = this.#client;
    this.#client = null;
    this.#catalog = null;
    this.#transport = null;
    if (client !== null) {
      try {
        await client.close();
      } catch {
        // Closing an already-closed transport is harmless.
      }
    }
  }

  get isClosing(): boolean {
    return this.#closing;
  }
}
