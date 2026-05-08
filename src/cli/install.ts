import { writeClaudeCodeConfig, writeOpenClawConfig } from "../server/client-config-writer.js";
import { startWizard } from "../wizard/server.js";

export type InstallArgs = {
  client: "claude-code" | "openclaw";
  home?: string;
  port?: number;
  log?: (msg: string) => void;
  serverCommand: string;
  serverArgs: string[];
};

export async function runInstall(args: InstallArgs): Promise<void> {
  const log = args.log ?? ((m) => console.log(m));
  log("Starting setup wizard …");

  const { url, waitForCompletion, stop } = await startWizard({
    home: args.home,
    port: args.port ?? 51937,
  });
  log(`Setup wizard is running at ${url}/setup`);
  log("Please open it in your browser, complete the wizard, I'll wait here.");

  try {
    await waitForCompletion;
  } finally {
    await stop();
  }

  log("✓ Wizard complete — registering MCP entry …");

  const writers: Record<InstallArgs["client"], typeof writeClaudeCodeConfig> = {
    "claude-code": writeClaudeCodeConfig,
    openclaw: writeOpenClawConfig,
  };
  const writer = writers[args.client];
  await writer({
    home: args.home ?? process.env.HOME ?? "",
    command: args.serverCommand,
    args: args.serverArgs,
  });
  log(`✓ Registered for ${args.client}. You can use the tools now.`);
}

// CLI entry point
if (import.meta.url === `file://${process.argv[1]}`) {
  const clientArg = process.argv.indexOf("--client");
  const rawClient = clientArg >= 0 ? process.argv[clientArg + 1] : undefined;
  const client: "claude-code" | "openclaw" = rawClient === "openclaw" ? "openclaw" : "claude-code";
  const here = new URL("./", import.meta.url).pathname;
  await runInstall({
    client,
    serverCommand: process.execPath,
    serverArgs: [`${here}../server/index.js`],
  });
}
