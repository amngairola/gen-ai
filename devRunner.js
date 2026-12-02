import { spawn } from "node:child_process";
import path from "node:path";

console.log("Starting Pragya AI (Backend + Frontend)...");

const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

// Start backend
const serverProcess = spawn(npmCmd, ["run", "dev"], {
  cwd: path.resolve("./server"),
  stdio: "inherit",
  shell: true,
});

// Start frontend
const clientProcess = spawn(npmCmd, ["run", "dev"], {
  cwd: path.resolve("./clint"),
  stdio: "inherit",
  shell: true,
});

function cleanup() {
  console.log("\nShutting down Pragya AI...");
  serverProcess.kill();
  clientProcess.kill();
  process.exit(0);
}

process.on("SIGINT", cleanup);
process.on("SIGTERM", cleanup);
