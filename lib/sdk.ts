export const MODEL = "claude-haiku-5-5";
// Shared by every model call: no built-in tools, no settings, no other servers.
const sdkEnv = { ...process.env };
delete sdkEnv.CLINIC_STAFF_KEY;
export const LOCKED_OPTIONS = {
  model: MODEL,
  tools: [] as string[],
  settingSources: [],
  strictMcpConfig: true,
  permissionMode: "dontAsk" as const,
  env: { ...sdkEnv, CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" },
};
