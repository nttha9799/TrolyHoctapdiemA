import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
let demoMode = false;
const cmdArgs = [];

for (const arg of args) {
  if (arg === "--demo") {
    demoMode = true;
  } else {
    cmdArgs.push(arg);
  }
}

if (cmdArgs.length === 0) {
  console.error("Usage: node scripts/cf-run.mjs [--demo] <tool> [args...]");
  process.exit(1);
}

const xdgConfigHome = path.join(os.homedir(), ".h-study-cloudflare");
fs.mkdirSync(xdgConfigHome, { recursive: true });

const env = {
  ...process.env,
  XDG_CONFIG_HOME: xdgConfigHome,
};

if (demoMode) {
  env.NEXT_PUBLIC_DEMO_MODE = "true";
}

const isWin = process.platform === "win32";
const child = spawn(isWin ? "npx.cmd" : "npx", cmdArgs, {
  stdio: "inherit",
  env,
  shell: isWin,
});

child.on("exit", (code) => {
  process.exit(code ?? 1);
});
