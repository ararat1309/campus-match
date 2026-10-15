import { afterEach, expect, it, vi } from "vitest";
import { ApiError, request, setSession } from "../src/api";
afterEach(() => {
  setSession("");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it("preserves status and safe translated errors for paid actions", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: "Club credit required" }), {
        status: 402,
      }),
    ),
  );
  await expect(request("/swipes/undo", "POST")).rejects.toMatchObject({
    status: 402,
  });
  await expect(request("/swipes/undo", "POST")).rejects.toBeInstanceOf(
    ApiError,
  );
});
it("times out stalled requests and forwards caller cancellation", async () => {
  vi.useFakeTimers();
  const fetchMock = vi.fn(
    (_url, options) =>
      new Promise((_resolve, reject) => {
        options.signal.addEventListener("abort", () =>
          reject(options.signal.reason),
        );
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  const result = request("/profile", "GET", undefined, undefined, {
    timeoutMs: 50,
  });
  const check = expect(result).rejects.toMatchObject({ name: "TimeoutError" });
  await vi.advanceTimersByTimeAsync(50);
  await check;
  const controller = new AbortController();
  const cancelled = request("/profile", "GET", undefined, undefined, {
    signal: controller.signal,
  });
  const cancellation = expect(cancelled).rejects.toMatchObject({
    name: "AbortError",
  });
  controller.abort();
  await cancellation;
});
