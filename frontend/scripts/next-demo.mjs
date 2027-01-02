import { spawn } from "node:child_process";

const [command = "dev", ...rest] = process.argv.slice(2);
const env = { ...process.env, NEXT_PUBLIC_SENTINEL_DEMO: "true" };
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", command, ...rest], {
  env,
  stdio: "inherit",
});

child.on("exit", (code) => process.exitCode = code ?? 1);
