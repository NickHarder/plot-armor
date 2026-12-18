/**
 * A small WebDriver BiDi client for Firefox (RL-06): Playwright drives only its own patched Firefox,
 * which cannot load an add-on, so the Firefox check starts the person's Firefox with its built-in
 * BiDi server and speaks the protocol over a WebSocket. The add-on's internal address is fixed in the
 * profile, so the test can open its popup; Firefox lets the protocol open an add-on's page only when
 * started with --remote-allow-system-access, and only in a tab the session created.
 */
import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A started Firefox and its BiDi session. */
export interface FirefoxSession {
  /** Sends one BiDi command and returns its result, or throws the error Firefox answered with. */
  send(method: string, params: Record<string, unknown>): Promise<Record<string, unknown>>;
  /** Ends the session and stops Firefox. */
  close(): Promise<void>;
}

/** The pending commands, by id, waiting for Firefox's answer. */
type PendingCommands = Map<
  number,
  { resolve: (result: Record<string, unknown>) => void; reject: (error: Error) => void }
>;

/** Waits for Firefox to print the address of its BiDi server, then returns it. */
function bidiAddressOf(firefoxProcess: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let printedText = ""; // what Firefox printed so far, searched for the address
    const timeout = setTimeout(
      () => reject(new Error(`Firefox printed no BiDi address:\n${printedText}`)),
      30_000,
    );
    firefoxProcess.stderr?.on("data", (chunk: Buffer) => {
      printedText += chunk.toString();
      const address = /WebDriver BiDi listening on (ws:\/\/\S+)/.exec(printedText)?.[1];
      if (address !== undefined) {
        clearTimeout(timeout);
        resolve(address);
      }
    });
    firefoxProcess.on("exit", (exitCode) => {
      clearTimeout(timeout);
      reject(new Error(`Firefox exited (${exitCode}) before its BiDi server started`));
    });
  });
}

/** Starts Firefox headless with a fresh profile and opens a BiDi session. */
export async function launchFirefox(
  firefoxBinary: string,
  addonUuids: Readonly<Record<string, string>>,
): Promise<FirefoxSession> {
  const profileDirectory = mkdtempSync(join(tmpdir(), "plot-armor-firefox-profile-"));
  writeFileSync(
    join(profileDirectory, "user.js"),
    [
      `user_pref("extensions.webextensions.uuids", ${JSON.stringify(JSON.stringify(addonUuids))});`,
      'user_pref("browser.shell.checkDefaultBrowser", false);',
      'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
      'user_pref("toolkit.telemetry.reportingpolicy.firstRun", false);',
      'user_pref("browser.aboutwelcome.enabled", false);',
      "",
    ].join("\n"),
  );
  const firefoxProcess = spawn(
    firefoxBinary,
    [
      "--headless",
      "--no-remote",
      "--profile",
      profileDirectory,
      "--remote-debugging-port",
      "0",
      "--remote-allow-system-access",
    ],
    {
      stdio: ["ignore", "ignore", "pipe"],
      // Firefox 159 dropped the --remote-allow-system-access flag above (kept for Firefox 140 to
      // 158) for this variable; without either, BiDi refuses to open a moz-extension:// page.
      env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" },
    },
  );
  const bidiAddress = await bidiAddressOf(firefoxProcess);
  const socket = new WebSocket(`${bidiAddress}/session`);
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener("open", () => resolve(), { once: true });
    socket.addEventListener("error", () => reject(new Error("the BiDi socket failed")), {
      once: true,
    });
  });
  const pendingCommands: PendingCommands = new Map();
  let nextCommandId = 1; // each command's id, counted up
  socket.addEventListener("message", (event) => {
    const answer = JSON.parse(String(event.data)) as {
      id?: number;
      result?: Record<string, unknown>;
      error?: string;
      message?: string;
    };
    if (answer.id === undefined) return; // an event, not an answer
    const pending = pendingCommands.get(answer.id);
    pendingCommands.delete(answer.id);
    if (answer.error !== undefined) {
      pending?.reject(new Error(`${answer.error}: ${answer.message ?? ""}`));
    } else {
      pending?.resolve(answer.result ?? {});
    }
  });

  /** Sends one command and waits for its answer. */
  function send(method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const commandId = nextCommandId;
    nextCommandId += 1;
    return new Promise((resolve, reject) => {
      pendingCommands.set(commandId, { resolve, reject });
      socket.send(JSON.stringify({ id: commandId, method, params }));
    });
  }

  await send("session.new", { capabilities: {} });
  return {
    send,
    async close(): Promise<void> {
      try {
        await send("session.end", {});
      } catch {
        // Firefox may close the session itself; it is stopped below either way.
      }
      socket.close();
      firefoxProcess.kill();
    },
  };
}
