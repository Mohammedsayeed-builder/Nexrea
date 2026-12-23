import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
  type CallToolResult,
  type Tool,
  type ToolAnnotations,
} from "@modelcontextprotocol/sdk/types.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { ReaderConfig } from "../config.js";
import { ReaderError, errorMessage, isReaderError } from "../errors.js";
import type { ProgressUpdate, ReaderService } from "../analysis/orchestrator.js";
import { READER_NAME, READER_VERSION } from "../analysis/orchestrator.js";
import type { ReaCatalog } from "../rea/client.js";
import { readerToolDefinitions, type ReaderTool } from "../tools/reader.js";

export interface ReaderServerBundle {
  readonly server: Server;
  readonly tools: readonly ReaderTool[];
}

const toTool = (tool: ReaderTool): Tool => ({
  name: tool.name,
  title: tool.title,
  description: tool.description,
  inputSchema: tool.inputSchema as Tool["inputSchema"],
  annotations: tool.annotations as ToolAnnotations,
});

const uniqueTools = (tools: readonly ReaderTool[]): readonly ReaderTool[] => {
  const seen = new Set<string>();
  for (const tool of tools) {
    if (seen.has(tool.name)) {
      throw new ReaderError(
        "TOOL_NAME_COLLISION",
        `Reader tool ${tool.name} is defined more than once.`,
        { details: { tool: tool.name } },
      );
    }
    seen.add(tool.name);
  }
  return tools;
};

const progressForwarder = (
  sendNotification: (notification: {
    method: "notifications/progress";
    params: { progressToken: string | number; progress: number; total?: number; message?: string };
  }) => Promise<void>,
  token: string | number | undefined,
): ((update: ProgressUpdate) => void) | undefined => {
  if (token === undefined) return undefined;
  return (update) => {
    void sendNotification({
      method: "notifications/progress",
      params: {
        progressToken: token,
        progress: update.progress,
        ...(update.total === undefined ? {} : { total: update.total }),
        ...(update.message === undefined ? {} : { message: update.message }),
      },
    }).catch(() => undefined);
  };
};

const errorResult = (error: unknown): CallToolResult => {
  const payload = isReaderError(error)
    ? error.toJSON()
    : {
        error: {
          code: "INTERNAL_ERROR",
          message: errorMessage(error),
          retryable: false,
          remediation: null,
          details: {},
        },
      };
  const text = JSON.stringify(payload);
  return {
    content: [{ type: "text", text }],
    structuredContent: payload,
    isError: true,
  };
};

const boundedResult = (payload: unknown, maxChars: number): CallToolResult => {
  const isObject =
    payload !== null && typeof payload === "object" && !Array.isArray(payload);
  const structured = (isObject ? payload : { result: payload }) as Record<string, unknown>;
  let text = JSON.stringify(structured);
  if (text.length <= maxChars) {
    return {
      content: [{ type: "text", text }],
      structuredContent: structured,
    };
  }

  const summarize = (value: unknown, budget: number): unknown => {
    const json = JSON.stringify(value) ?? "";
    if (json.length <= budget) return value;
    if (typeof value === "string") {
      return `${value.slice(0, Math.max(0, budget - 80))}… [truncated; original ${value.length} chars]`;
    }
    if (Array.isArray(value)) {
      const items: unknown[] = [];
      let used = 0;
      for (const item of value) {
        const itemText = JSON.stringify(item) ?? "";
        if (used + itemText.length > Math.max(0, budget - 300)) break;
        items.push(item);
        used += itemText.length;
      }
      return {
        truncated: true,
        total_items: value.length,
        returned_items: items.length,
        items,
        note: "Array bounded for this response; request a smaller page or narrower filter for the remainder.",
      };
    }
    if (value !== null && typeof value === "object") {
      const record = value as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      let used = 0;
      for (const [key, item] of Object.entries(record)) {
        const itemText = JSON.stringify(item) ?? "";
        const allowance = Math.max(200, Math.min(1_500, budget - used));
        if (itemText.length <= allowance) {
          out[key] = item;
          used += itemText.length;
        } else {
          out[key] = summarize(item, allowance);
          used += allowance;
        }
        if (used > budget) break;
      }
      return out;
    }
    return value;
  };

  const trimmed: Record<string, unknown> = {};
  const keys = Object.keys(structured);
  const perKeyBudget = Math.max(600, Math.floor((maxChars - 1_500) / Math.max(1, keys.length)));
  const omittedKeys: string[] = [];
  let used = 0;
  for (const [key, value] of Object.entries(structured)) {
    const summarized = summarize(value, perKeyBudget);
    const length = (JSON.stringify(summarized) ?? "").length;
    if (used + length > maxChars - 1_500) {
      omittedKeys.push(key);
      continue;
    }
    trimmed[key] = summarized;
    used += length;
  }
  trimmed._output_bounded = {
    original_chars: text.length,
    max_chars: maxChars,
    ...(omittedKeys.length > 0 ? { omitted_keys: omittedKeys } : {}),
    note: "This response exceeded NEXREA_MAX_OUTPUT_CHARS and was bounded. Large values were truncated or summarized; scalar fields such as analysis_id and report_path are preserved. Request smaller pages, narrow filters, or read the persisted report path where present.",
  };
  text = JSON.stringify(trimmed);
  if (text.length <= maxChars) {
    return {
      content: [{ type: "text", text }],
      structuredContent: trimmed,
    };
  }
  const skeleton: Record<string, unknown> = {
    truncated: true,
    original_chars: text.length,
    max_chars: maxChars,
    message:
      "The tool result exceeded NEXREA_MAX_OUTPUT_CHARS. Request a smaller page or a narrower filter; the complete analysis remains persisted.",
    top_level: Object.fromEntries(
      Object.entries(structured).map(([key, value]) => [
        key,
        Array.isArray(value)
          ? { type: "array", items: value.length }
          : value !== null && typeof value === "object"
            ? { type: "object", keys: Object.keys(value as Record<string, unknown>).slice(0, 30) }
            : { type: typeof value, value: typeof value === "string" ? value.slice(0, 300) : value },
      ]),
    ),
    preview: text.slice(0, Math.max(0, maxChars - 1_500)),
  };
  text = JSON.stringify(skeleton);
  return {
    content: [{ type: "text", text }],
    structuredContent: skeleton,
  };
};

export async function callReaderTool(
  tool: ReaderTool,
  args: unknown,
  extra: {
    readonly signal: AbortSignal;
    readonly _meta?: { readonly progressToken?: string | number };
    readonly sendNotification: (notification: {
      method: "notifications/progress";
      params: {
        progressToken: string | number;
        progress: number;
        total?: number;
        message?: string;
      };
    }) => Promise<void>;
  },
  maxChars: number,
): Promise<CallToolResult> {
  try {
    const payload = await tool.handler(args, {
      signal: extra.signal,
      onProgress: progressForwarder(extra.sendNotification, extra._meta?.progressToken),
    });
    return boundedResult(payload, maxChars);
  } catch (error) {
    return errorResult(error);
  }
}

export function createReaderServer(
  service: ReaderService,
  config: ReaderConfig,
): ReaderServerBundle {
  const tools = uniqueTools(readerToolDefinitions(service));
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const server = new Server(
    { name: READER_NAME, version: READER_VERSION },
    {
      capabilities: { tools: { listChanged: false } },
      instructions:
        "Static APK understanding tools orchestrated through a connected REA MCP server. Start with nexrea_capabilities, then nexrea_analyze. All outputs are summary-first and pageable. The reader never executes the APK and never invokes ADB, Frida or JEB.",
    },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map(toTool),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const tool = byName.get(request.params.name);
    if (tool === undefined) {
      throw new McpError(
        ErrorCode.InvalidParams,
        `Unknown reader tool ${request.params.name}. Call tools/list for the reader tool catalog.`,
      );
    }
    return callReaderTool(
      tool,
      request.params.arguments ?? {},
      {
        signal: extra.signal,
        ...(extra._meta?.progressToken === undefined
          ? {}
          : { _meta: { progressToken: extra._meta.progressToken } }),
        sendNotification: extra.sendNotification as unknown as (notification: {
          method: "notifications/progress";
          params: {
            progressToken: string | number;
            progress: number;
            total?: number;
            message?: string;
          };
        }) => Promise<void>,
      },
      config.maxOutputChars,
    );
  });

  return { server, tools };
}

export function assertNoCollisions(
  catalog: ReaCatalog,
  readerTools: readonly ReaderTool[],
): void {
  const readerNames = new Set(readerTools.map((tool) => tool.name));
  const collisions = catalog.tools
    .map((tool) => tool.name)
    .filter((name) => readerNames.has(name));
  if (collisions.length > 0) {
    throw new ReaderError(
      "TOOL_NAME_COLLISION",
      `Reader and upstream REA tool names collide: ${collisions.join(", ")}. Refusing to shadow upstream tools.`,
      {
        details: { collisions, upstream_tool_count: catalog.tool_count },
        remediation:
          "Upgrade the reader or REA so the namespaces remain disjoint; the combined server never shadows upstream tools.",
      },
    );
  }
}

export function createCombinedServer(
  service: ReaderService,
  catalog: ReaCatalog,
  config: ReaderConfig,
): ReaderServerBundle {
  const tools = uniqueTools(readerToolDefinitions(service));
  assertNoCollisions(catalog, tools);
  const readerByName = new Map(tools.map((tool) => [tool.name, tool]));
  const allUpstream = catalog.tools.map((tool) => tool);
  const server = new Server(
    { name: `${READER_NAME} Combined`, version: READER_VERSION },
    {
      capabilities: { tools: { listChanged: false } },
      instructions:
        "Transparent combined MCP: all upstream REA tools are proxied with their original names, descriptions, schemas, annotations, results and errors, plus nexrea_* evidence-led understanding tools. Reader tools are static-only and never invoke device/runtime tools. Upstream tool calls are passed through unchanged.",
    },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [...allUpstream, ...tools.map(toTool)],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const reader = readerByName.get(request.params.name);
    if (reader !== undefined) {
      return callReaderTool(
        reader,
        request.params.arguments ?? {},
        {
          signal: extra.signal,
          ...(extra._meta?.progressToken === undefined
            ? {}
            : { _meta: { progressToken: extra._meta.progressToken } }),
          sendNotification: extra.sendNotification as unknown as (notification: {
            method: "notifications/progress";
            params: {
              progressToken: string | number;
              progress: number;
              total?: number;
              message?: string;
            };
          }) => Promise<void>,
        },
        config.maxOutputChars,
      );
    }
    try {
      return await service.client.callToolRaw(
        request.params.name,
        request.params.arguments ?? {},
        {
          signal: extra.signal,
          timeoutMs: config.reaTimeoutMs,
          onProgress: (update) => {
            const token = extra._meta?.progressToken;
            if (token === undefined) return;
            void extra
              .sendNotification({
                method: "notifications/progress",
                params: {
                  progressToken: token,
                  progress: update.progress,
                  ...(update.total === undefined ? {} : { total: update.total }),
                  ...(update.message === undefined ? {} : { message: update.message }),
                },
              })
              .catch(() => undefined);
          },
        },
      );
    } catch (error) {
      if (error instanceof McpError) {
        // The upstream client already wrapped REA's JSON-RPC error message as
        // `MCP error <code>: <message>`. Passing that McpError to this server's
        // error handler would prefix it a second time, so forward the original
        // JSON-RPC code/message/data unchanged.
        const prefix = `MCP error ${error.code}: `;
        const message = error.message.startsWith(prefix)
          ? error.message.slice(prefix.length)
          : error.message;
        throw Object.assign(new Error(message), {
          code: error.code,
          ...(error.data === undefined ? {} : { data: error.data }),
        });
      }
      throw new McpError(
        ErrorCode.InternalError,
        `Upstream REA tool ${request.params.name} failed: ${errorMessage(error)}`,
        isReaderError(error)
          ? { code: error.code, details: error.details, remediation: error.remediation }
          : undefined,
      );
    }
  });

  return { server, tools };
}

export function installShutdown(options: {
  server: Server;
  service: ReaderService;
  label: string;
}): void {
  let closing = false;
  const close = async (code: number): Promise<void> => {
    if (closing) return;
    closing = true;
    try {
      await options.server.close();
    } catch {
      // The transport may already be closed.
    }
    try {
      await options.service.close();
    } catch {
      // Child teardown is best-effort; the process is exiting.
    }
    process.exit(code);
  };
  process.on("SIGINT", () => {
    void close(0);
  });
  process.on("SIGTERM", () => {
    void close(0);
  });
  process.stdin.on("end", () => {
    void close(0);
  });
  process.on("uncaughtException", (error) => {
    console.error(`[${options.label}] uncaught exception:`, error);
    void close(1);
  });
  process.on("unhandledRejection", (error) => {
    console.error(`[${options.label}] unhandled rejection:`, error);
    void close(1);
  });
}
