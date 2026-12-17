/** One log line per failed Passport call: HTTP status + error code + short message. Never headers, keys or bodies. */

export type PassportFailure = { status: number | null; code: string; message: string };

const MAX_MESSAGE = 200;

function clean(v: unknown): string {
  return String(v).replace(/\s+/g, " ").trim().slice(0, MAX_MESSAGE);
}

/** Reads the code/message Passport put in an error body (Nest `{statusCode,message,error}` or `{code,message}`). */
export function failureFromResponse(status: number, body: unknown): PassportFailure {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const nested = b.error && typeof b.error === "object" ? (b.error as Record<string, unknown>) : {};
  const code = b.code ?? nested.code ?? (typeof b.error === "string" ? b.error : undefined) ?? "unknown";
  const msg = b.message ?? nested.message ?? "";
  return { status, code: clean(code), message: clean(Array.isArray(msg) ? msg.join("; ") : msg) };
}

export function failureFromError(err: unknown): PassportFailure {
  const e = err as { name?: unknown; message?: unknown } | null;
  const name = e && typeof e.name === "string" ? e.name : "error";
  return {
    status: null,
    code: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network_error",
    message: clean(e?.message ?? ""),
  };
}

export function formatPassportFailure(op: string, f: PassportFailure): string {
  return `[tw-billing] passport call failed op=${op} status=${f.status ?? "none"} code=${f.code} message=${JSON.stringify(f.message)}`;
}

export type PassportLog = (line: string) => void;

export function logPassportFailure(op: string, f: PassportFailure, log: PassportLog = console.error): void {
  log(formatPassportFailure(op, f));
}
