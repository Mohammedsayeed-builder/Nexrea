#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "../config.js";
import { ReaderError, errorMessage } from "../errors.js";
import { ReaderService } from "../analysis/orchestrator.js";
import { assertCompatible, buildCompatibilityReport } from "../rea/capabilities.js";
import { createCombinedServer, installShutdown } from "./runtime.js";
const config = loadConfig();
const service = new ReaderService({ config });
const transport = new StdioServerTransport();
try {
    const catalog = await service.client.ensureConnected();
    const compatibility = buildCompatibilityReport(catalog);
    assertCompatible(compatibility);
    const bundle = createCombinedServer(service, catalog, config);
    await bundle.server.connect(transport);
    installShutdown({ server: bundle.server, service, label: "REAforge Combined" });
    console.error(`[REAforge Combined] ready: ${catalog.tool_count} upstream REA tools + ${bundle.tools.length} reader tools; REA ${catalog.server.name} ${catalog.server.version}`);
}
catch (error) {
    const message = errorMessage(error);
    const code = error instanceof ReaderError ? ` (${error.code})` : "";
    console.error(`[REAforge Combined] startup failed${code}: ${message}`);
    try {
        await service.close();
    }
    catch {
        // Nothing else to clean up.
    }
    process.exit(1);
}
//# sourceMappingURL=combined-main.js.map