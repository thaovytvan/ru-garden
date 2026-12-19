import { test } from "node:test";
import assert from "node:assert/strict";
import { AiUnavailableError, requestWithRetry } from "../src/services/ai-request";

const immediate = async () => {};
test("503 retries with configured fallback and returns a real answer", async () => {
  const models: string[] = [];
  const delays: number[] = [];
  const text = await requestWithRetry(async model => {
    models.push(model);
    if (models.length === 1) throw Object.assign(new Error("busy"), { status: 503 });
    return "answer";
  }, "primary", "fallback", { sleep: async ms => { delays.push(ms); } });
  assert.equal(text, "answer");
  assert.deepEqual(models, ["primary", "fallback"]);
  assert.equal(delays.length, 1);
});
test("deadline aborts in-flight request before fallback is started", async () => {
  let aborted = false;
  const answer = await requestWithRetry(async (model, signal) => {
    if (model === "primary") return new Promise<string>((_, reject) => {
      signal.addEventListener("abort", () => { aborted = true; reject(new Error("aborted")); });
    });
    assert.equal(aborted, true);
    return "fallback answer";
  }, "primary", "fallback", { timeoutMs: 5, sleep: immediate });
  assert.equal(answer, "fallback answer");
});
test("permanent failures do not retry and never become successful answers", async () => {
  for (const status of [400, 401, 403, 404]) {
    let count = 0;
    await assert.rejects(requestWithRetry(async () => {
      count++;
      throw Object.assign(new Error("invalid"), { status });
    }, "primary", "fallback", { sleep: immediate }),
    (error: unknown) => error instanceof AiUnavailableError && error.code === `HTTP_${status}`);
    assert.equal(count, 1);
  }
});
test("persistent overload stops after 3 attempts with increasing backoff", async () => {
  let count = 0; const delays: number[] = [];
  await assert.rejects(requestWithRetry(async () => {
    count++; throw Object.assign(new Error("busy"), { status: 503 });
  }, "primary", undefined, { sleep: async ms => { delays.push(ms); } }), AiUnavailableError);
  assert.equal(count, 3);
  assert.equal(delays.length, 2);
  assert(delays[1] > delays[0]);
});
test("successful request clears its deadline instead of aborting later", async () => {
  let signal: AbortSignal | undefined;
  await requestWithRetry(async (_, current) => { signal = current; return "ok"; }, "primary", undefined, { timeoutMs: 5 });
  await new Promise(resolve => setTimeout(resolve, 15));
  assert.equal(signal?.aborted, false);
});
