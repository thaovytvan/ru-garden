export class AiUnavailableError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "AiUnavailableError";
  }
}

// Keep retries bounded so the chat can recover instead of waiting indefinitely.
export async function requestWithRetry<T>(
  request: (model: string, signal: AbortSignal) => Promise<T>,
  model: string,
  fallback?: string,
  options: { timeoutMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<T> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)));
  for (let attempt = 0; attempt < 3; attempt++) {
    const selected = attempt > 0 && fallback ? fallback : model;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      console.log(`[AI TRACE] Gemini attempt ${attempt + 1}/3; model: ${selected}`);
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new AiUnavailableError("TIMEOUT"));
          controller.abort();
        }, options.timeoutMs ?? 25000);
      });
      return await Promise.race([request(selected, controller.signal), deadline]);
    } catch (error) {
      const status = (error as { status?: number })?.status;
      const timeout = controller.signal.aborted;
      const retryable = timeout || [408, 429, 500, 502, 503, 504].includes(status ?? 0);
      const code = timeout ? "TIMEOUT" : error instanceof AiUnavailableError ? error.code : status ? `HTTP_${status}` : "INVALID_RESPONSE_OR_NETWORK";
      // Do not log provider bodies/URLs, which may contain credentials or prompts.
      console.warn(`[AI TRACE] Gemini attempt failed; model: ${selected}; code: ${code}`);
      if (!retryable || attempt === 2) throw new AiUnavailableError(code);
    } finally {
      clearTimeout(timer);
    }
    await sleep(1000 * 2 ** attempt + Math.floor(Math.random() * 250));
  }
  throw new AiUnavailableError("UNAVAILABLE");
}
