/** One-line Passport failure logging for tw-billing (J8): status + machine code only. */

/** Only the machine code from the error body is kept, and only if it looks like one: never body text. */
export async function readErrorCode(res: Response): Promise<string> {
  try {
    const code = ((await res.json()) as { code?: unknown } | null)?.code;
    return typeof code === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(code) ? code : "none";
  } catch {
    return "none";
  }
}

// Passport's 4xx/5xx used to vanish into a bare 502 (J8); one line, no body, keys or email.
export function logPassportFailure(path: string, status: number | "exception", code: string): void {
  console.error(`[tw-billing] passport call failed path=${path} status=${status} code=${code}`);
}
