import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAsyncAction } from "../src/shared/useAsyncAction";
import { usePolling } from "../src/shared/usePolling";
import { useSwipeGesture } from "../src/dating/useSwipeGesture";
import { usePhotoCarousel } from "../src/dating/usePhotoCarousel";
import { useRegistration } from "../src/profile/useRegistration";
import { changeStudyLevel, empty } from "../src/profile/model";
import { mergeMessages } from "../src/dating/useChatMessages";
import { createDemoGateway } from "../src/dating/demoGateway";
import { demoPeople } from "../src/dating/demo";

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("request lifecycle", () => {
  it("prevents duplicate submissions before React has re-rendered", async () => {
    const pending = deferred();
    const fn = vi.fn(() => pending.promise);
    const { result } = renderHook(() => useAsyncAction());
    let running!: Promise<void>;
    act(() => {
      running = result.current.run(fn);
      void result.current.run(fn);
    });
    expect(fn).toHaveBeenCalledTimes(1);
    await act(async () => {
      pending.resolve();
      await running;
    });
    expect(result.current.busy).toBe(false);
  });
  it("does not overlap slow polls and aborts on conversation change", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: false,
    });
    const pending = deferred();
    const poll = vi.fn((_signal: AbortSignal) => pending.promise);
    const { rerender, unmount } = renderHook(
      ({ id }) => usePolling(id, poll, vi.fn()),
      { initialProps: { id: "a" } },
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20000);
    });
    expect(poll).toHaveBeenCalledTimes(1);
    const signal = poll.mock.calls[0][0];
    rerender({ id: "b" });
    expect(signal.aborted).toBe(true);
    await act(async () => {
      pending.resolve();
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(poll).toHaveBeenCalledTimes(2);
    unmount();
    expect(poll.mock.calls[1][0].aborted).toBe(true);
  });
  it("deduplicates and orders history against a concurrent poll", () => {
    const m = (id: number) => ({
      id,
      text: "hi",
      mine: true,
      created_at: "now",
    });
    expect(mergeMessages([m(2), m(3)], [m(1), m(2)]).map((x) => x.id)).toEqual([
      1, 2, 3,
    ]);
  });
});

describe("registration", () => {
  it("resets the course when switching to a shorter degree", () => {
    expect(changeStudyLevel({ ...empty, course: 4 }, "master").course).toBe(1);
  });
  it("does not advance past photos when none are uploaded", async () => {
    vi.stubGlobal("scrollTo", vi.fn());
    const { result } = renderHook(() => useRegistration(true));
    act(() => result.current.setStep(3));
    await act(async () =>
      result.current.next({ preventDefault() {} } as React.FormEvent),
    );
    expect(result.current.step).toBe(3);
    expect(result.current.error).toContain("фотографию");
  });
});

describe("swipe and photo controls", () => {
  it("resets the carousel per person and wraps navigation", () => {
    const { result, rerender } = renderHook(
      ({ id }) => usePhotoCarousel(id, 3),
      { initialProps: { id: "a" } },
    );
    act(() => result.current.setPhotoIndex((i) => i - 1));
    expect(result.current.photoIndex).toBe(2);
    rerender({ id: "b" });
    expect(result.current.photoIndex).toBe(0);
  });
  it("ignores gestures that start on photo navigation buttons", () => {
    vi.stubGlobal("PointerEvent", MouseEvent);
    const swipe = vi.fn();
    function Card() {
      const { handlers } = useSwipeGesture("a", false, swipe);
      return (
        <article data-testid="card" {...handlers}>
          <button>Next photo</button>
        </article>
      );
    }
    render(<Card />);
    fireEvent.pointerDown(screen.getByText("Next photo"), {
      clientX: 0,
      clientY: 0,
    });
    fireEvent.pointerUp(screen.getByTestId("card"), {
      clientX: 130,
      clientY: 0,
    });
    expect(swipe).not.toHaveBeenCalled();
    const card = screen.getByTestId("card");
    card.setPointerCapture = vi.fn();
    fireEvent.pointerDown(card, { clientX: 0, clientY: 0 });
    fireEvent.pointerUp(card, { clientX: 130, clientY: 0 });
    expect(swipe).toHaveBeenCalledWith("like");
  });
});

it("keeps preview state isolated and retries messages idempotently", async () => {
  const a = createDemoGateway(),
    b = createDemoGateway();
  await a.swipe(demoPeople[0], "like");
  expect((await a.feed()).profiles).toHaveLength(2);
  expect((await b.feed()).profiles).toHaveLength(3);
  const chat = (await a.chats()).items[0];
  const input = { text: "Hello", client_id: "same-retry" };
  const first = await a.send(chat.id, input);
  expect(await a.send(chat.id, input)).toEqual(first);
  expect((await a.messages(chat.id)).items).toHaveLength(1);
});
