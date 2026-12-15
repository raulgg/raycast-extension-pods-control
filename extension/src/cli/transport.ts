import { execFile, type ExecFileOptions } from "child_process";
import { findCliPath } from "./discovery";
import {
  CliError,
  CliStatusError,
  ERROR_MESSAGES,
  toErrorCode,
  type CliDiagnostics,
  type CliErrorCode,
  type CliProcessFailureKind,
} from "./errors";
import { parseCliResourcePayload, parseCliStatusPayload } from "./protocol";
import type {
  CliInterruptedPayload,
  CliResourceOrInterruptedPayload,
  CliResourcePayload,
  CliStatusPayload,
} from "./types";

// Allow time for the device to settle before the CLI confirms a change.
const CLI_TIMEOUT_MS = 15000;
const CLI_KILL_GRACE_MS = 2000;
const CLI_MAX_BUFFER_BYTES = 64 * 1024;
const CLI_DIAGNOSTIC_LIMIT_CHARS = 4096;
const CLI_TOKEN_LIMIT_CHARS = 80;

interface ExecError extends Error {
  code?: number | string | null;
  killed?: boolean;
  signal?: string | number | null;
}

interface ExecFileResult {
  stdout: string;
  stderr: string;
  error: ExecError | null;
  timedOut: boolean;
}

function outputString(output: unknown): string {
  return typeof output === "string" ? output : String(output ?? "");
}

function execFileAsync(file: string, args: string[], options: ExecFileOptions): Promise<ExecFileResult> {
  return new Promise((resolve) => {
    let settled = false;
    let timedOut = false;
    let timeoutTimer: ReturnType<typeof setTimeout> | undefined;
    let killTimer: ReturnType<typeof setTimeout> | undefined;

    const finish = (error: ExecError | null, stdout: unknown, stderr: unknown) => {
      if (settled) return;
      settled = true;
      if (timeoutTimer) clearTimeout(timeoutTimer);
      if (killTimer) clearTimeout(killTimer);
      resolve({ stdout: outputString(stdout), stderr: outputString(stderr), error, timedOut });
    };

    try {
      const { timeout, ...execOptions } = options;
      const child = execFile(file, args, { ...execOptions, encoding: "utf-8" }, (error, stdout, stderr) => {
        finish(error as ExecError | null, stdout, stderr);
      });

      // Track our own timeout to distinguish it from an external signal.
      if (!settled && typeof timeout === "number" && timeout > 0) {
        timeoutTimer = setTimeout(() => {
          timedOut = true;
          child?.kill("SIGTERM");
          killTimer = setTimeout(() => {
            if (!settled) child?.kill("SIGKILL");
          }, CLI_KILL_GRACE_MS);
        }, timeout);
      }
    } catch (error) {
      finish(error as ExecError, "", "");
    }
  });
}

function boundedText(value: string, limit: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= limit) return trimmed;
  return `${trimmed.slice(0, limit)}…`;
}

function isMaxBufferError(error: ExecError): boolean {
  return error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" || /maxbuffer/i.test(error.message);
}

function processFailureKind(error: ExecError, timedOut: boolean): CliProcessFailureKind {
  if (isMaxBufferError(error)) return "max-buffer";
  if (timedOut) return "timeout";
  if (error.killed === true || (error.signal !== null && error.signal !== undefined)) return "killed";
  return "process";
}

function diagnosticsFor(
  error: ExecError,
  stderr: string,
  timedOut: boolean,
  payload: CliResourcePayload | CliStatusPayload | CliInterruptedPayload | null,
): CliDiagnostics {
  return {
    kind: processFailureKind(error, timedOut),
    stderr: boundedText(stderr, CLI_DIAGNOSTIC_LIMIT_CHARS),
    exitCode: typeof error.code === "number" || typeof error.code === "string" ? error.code : null,
    signal:
      typeof error.signal === "number" || typeof error.signal === "string"
        ? error.signal
        : payload?.result === "interrupted"
          ? payload.signal
          : null,
  };
}

function diagnosticsMessage(diagnostics: CliDiagnostics): string {
  const details: string[] = [];
  if (diagnostics.exitCode !== null) details.push(`Exit status: ${diagnostics.exitCode}`);
  if (diagnostics.signal !== null) details.push(`Signal: ${diagnostics.signal}`);
  if (diagnostics.stderr) details.push(`stderr: ${diagnostics.stderr}`);
  return details.join("\n");
}

function withDiagnostics(lead: string, diagnostics: CliDiagnostics | null): string {
  const details = diagnostics ? diagnosticsMessage(diagnostics) : "";
  return details ? `${lead}\n\nCLI diagnostics:\n${details}` : lead;
}

function processFailureMessage(diagnostics: CliDiagnostics): string {
  const base =
    diagnostics.kind === "timeout"
      ? "The pods-control CLI timed out."
      : diagnostics.kind === "max-buffer"
        ? "The pods-control CLI produced too much output."
        : diagnostics.kind === "killed"
          ? `The pods-control CLI was terminated${diagnostics.signal === null ? "" : ` by ${diagnostics.signal}`}.`
          : ERROR_MESSAGES.unknown;
  return withDiagnostics(base, diagnostics);
}

function unknownTokenMessage(payloadError: string | undefined, diagnostics: CliDiagnostics | null): string {
  const token = payloadError ? boundedText(payloadError, CLI_TOKEN_LIMIT_CHARS) : "";
  const lead = token ? `The pods-control CLI reported "${token}".` : ERROR_MESSAGES.unknown;
  return withDiagnostics(lead, diagnostics);
}

function throwInvalidResponse(
  payload: CliResourceOrInterruptedPayload | null = null,
  diagnostics: CliDiagnostics | null = null,
): never {
  const message = withDiagnostics(ERROR_MESSAGES["invalid-response"], diagnostics);
  throw new CliError("invalid-response", payload, message, diagnostics);
}

type CommandPayload = CliResourcePayload | CliStatusPayload;

function isNoOpPayload(payload: { result: string }): payload is CliResourcePayload {
  return payload.result === "no-op";
}

function throwUnlessOk<Payload extends CommandPayload>(
  payload: Payload | CliInterruptedPayload,
  diagnostics: CliDiagnostics | null,
  throwCommandError: (
    code: CliErrorCode,
    payload: Payload,
    messageOverride: string | undefined,
    diagnostics: CliDiagnostics | null,
    details?: string,
  ) => never,
): asserts payload is Payload & { result: "ok" } {
  if (payload.result === "interrupted") {
    const message = diagnostics
      ? processFailureMessage({ ...diagnostics, kind: "killed" })
      : `The pods-control CLI was interrupted by signal ${payload.signal}.`;
    throw new CliError("unknown", payload, message, diagnostics);
  }
  if (isNoOpPayload(payload)) {
    throw new CliError("no-op", payload, undefined, diagnostics);
  }
  if (payload.result !== "ok") {
    const code = toErrorCode(payload.error);
    if (!diagnostics) {
      throwCommandError(code, payload, code === "unknown" ? unknownTokenMessage(payload.error, null) : undefined, null);
    }
    if (code === "unknown") {
      throwCommandError(code, payload, unknownTokenMessage(payload.error, diagnostics), diagnostics);
    }
    const message = ERROR_MESSAGES[code];
    throwCommandError(code, payload, message, diagnostics, withDiagnostics(message, diagnostics));
  }
}

async function executeCli<Payload extends CommandPayload>(
  args: string[],
  parsePayload: (stdout: string) => Payload | CliInterruptedPayload | null,
  selectFailurePayload: (payload: Payload | CliInterruptedPayload | null) => CliResourceOrInterruptedPayload | null,
  throwCommandError: (
    code: CliErrorCode,
    payload: Payload,
    messageOverride: string | undefined,
    diagnostics: CliDiagnostics | null,
    details?: string,
  ) => never,
): Promise<Payload> {
  const cliPath = findCliPath();
  if (!cliPath) {
    throw new CliError("not-installed");
  }

  const { stdout, stderr, error, timedOut } = await execFileAsync(cliPath, [...args, "--json"], {
    timeout: CLI_TIMEOUT_MS,
    maxBuffer: CLI_MAX_BUFFER_BYTES,
  });
  const rawResponse = stdout.trim();
  const payload = parsePayload(stdout);

  if (error) {
    const diagnostics = diagnosticsFor(error, stderr, timedOut, payload);

    // Partial output from an interrupted process cannot confirm a result.
    if (diagnostics.kind === "timeout" || diagnostics.kind === "max-buffer" || diagnostics.kind === "killed") {
      throw new CliError("unknown", selectFailurePayload(payload), processFailureMessage(diagnostics), diagnostics);
    }

    if (rawResponse && !payload) throwInvalidResponse(null, diagnostics);
    if (payload) throwUnlessOk(payload, diagnostics, throwCommandError);
    throw new CliError("unknown", null, processFailureMessage(diagnostics), diagnostics);
  }

  if (!payload) throwInvalidResponse();
  throwUnlessOk(payload, null, throwCommandError);
  return payload;
}

export function runCliResource(args: string[]): Promise<CliResourcePayload> {
  return executeCli(
    args,
    (stdout) => parseCliResourcePayload(stdout, args),
    (payload) => payload,
    (code, payload, messageOverride, diagnostics, details) => {
      throw new CliError(code, payload, messageOverride, diagnostics, details);
    },
  );
}

export function runCliStatus(): Promise<CliStatusPayload> {
  return executeCli(
    ["status"],
    parseCliStatusPayload,
    (payload) => (payload?.result === "interrupted" ? payload : null),
    (code, payload, messageOverride, diagnostics, details) => {
      throw new CliStatusError(code, payload, messageOverride, diagnostics, details);
    },
  );
}
