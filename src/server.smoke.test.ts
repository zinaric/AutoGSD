import { describe, it, expect, afterEach } from "vitest";
import { spawn, type ChildProcess } from "child_process";
import path from "path";

function sendJsonRpc(proc: ChildProcess, method: string, params: Record<string, unknown> = {}, id?: number): void {
  const msg: Record<string, unknown> = { jsonrpc: "2.0", method, params };
  if (id !== undefined) msg.id = id;
  proc.stdin!.write(JSON.stringify(msg) + "\n");
}

function collectOutput(proc: ChildProcess, timeoutMs: number = 5000): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    let scheduleTimer: ReturnType<typeof setTimeout> | undefined;

    const hardTimer = setTimeout(() => resolve(data), timeoutMs);

    const scheduleResolve = () => {
      if (scheduleTimer) clearTimeout(scheduleTimer);
      scheduleTimer = setTimeout(() => {
        clearTimeout(hardTimer);
        resolve(data);
      }, 200);
    };

    proc.stdout!.on("data", (chunk: Buffer) => {
      data += chunk.toString();
      if (data.includes('"jsonrpc"')) {
        scheduleResolve();
      }
    });

    proc.on("error", (err) => {
      clearTimeout(hardTimer);
      if (scheduleTimer) clearTimeout(scheduleTimer);
      reject(err);
    });
  });
}

describe("MCP Server Smoke Test (DLVR-05)", () => {
  let serverProc: ChildProcess | null = null;

  afterEach(() => {
    if (serverProc && !serverProc.killed) {
      serverProc.kill("SIGTERM");
    }
    serverProc = null;
  });

  function startServer(): ChildProcess {
    const indexPath = path.join(process.cwd(), "src", "index.ts");
    // Use cmd /c on Windows to avoid DEP0190 shell+args warning; on Unix use the binary directly
    const isWindows = process.platform === "win32";
    const cmd = isWindows ? "cmd" : "npx";
    const args = isWindows ? ["/c", "npx", "tsx", indexPath] : ["tsx", indexPath];
    const proc = spawn(cmd, args, {
      stdio: ["pipe", "pipe", "pipe"],
      cwd: process.cwd(),
    });
    serverProc = proc;
    return proc;
  }

  it("starts and responds to initialize request", async () => {
    const proc = startServer();

    // Wait for process to start
    await new Promise((r) => setTimeout(r, 1500));

    sendJsonRpc(proc, "initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "test-client", version: "1.0" },
    }, 1);

    const output = await collectOutput(proc, 5000);
    expect(output).toContain('"jsonrpc"');
    expect(output).toContain('"result"');
  }, 15000);

  it("lists all four tools and does not include old tool names", async () => {
    const proc = startServer();
    await new Promise((r) => setTimeout(r, 1500));

    // Must initialize first
    sendJsonRpc(proc, "initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "test-client", version: "1.0" },
    }, 1);

    await new Promise((r) => setTimeout(r, 1000));

    // Send initialized notification (no id — it's a notification)
    proc.stdin!.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

    await new Promise((r) => setTimeout(r, 500));

    // Now list tools
    sendJsonRpc(proc, "tools/list", {}, 2);

    const output = await collectOutput(proc, 5000);
    // All four current tools must be present
    expect(output).toContain("autogsd-run-full-lifecycle");
    expect(output).toContain("autogsd-run-phase");
    expect(output).toContain("autogsd-get-run-status");
    expect(output).toContain("autogsd-dry-run");
    // Old tool names must not appear
    expect(output).not.toContain('"autogsd-run"');
    expect(output).not.toContain('"autogsd-status"');
  }, 15000);
});
