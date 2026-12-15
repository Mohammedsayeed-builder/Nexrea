#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "../config.js";
import { ReaderService } from "../analysis/orchestrator.js";
import { createReaderServer, installShutdown } from "./runtime.js";
const config = loadConfig();
const service = new ReaderService({ config });
const bundle = createReaderServer(service, config);
const transport = new StdioServerTransport();
await bundle.server.connect(transport);
installShutdown({ server: bundle.server, service, label: "REAforge" });
console.error(`[REAforge] ready: ${bundle.tools.length} reader tools, state=${config.stateDir}, reports=${config.reportsDir}`);
//# sourceMappingURL=reader-main.js.map