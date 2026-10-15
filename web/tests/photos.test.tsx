import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import * as api from "../src/api";
import { useProfilePhotos } from "../src/profile/useProfilePhotos";
import { useClubEntitlements } from "../src/dating/useClubEntitlements";

it("reconciles a committed photo deletion after the response is lost", async () => {
  const request = vi
    .spyOn(api, "request")
    .mockResolvedValueOnce([{ id: "a" }, { id: "b" }] as never)
    .mockRejectedValueOnce(new Error("Response lost"))
    .mockResolvedValueOnce([{ id: "b" }] as never);
  const { result } = renderHook(() => useProfilePhotos(false, false, vi.fn()));
  await act(async () => result.current.loadPhotos());
  await act(async () => {
    await expect(
      result.current.updatePhotos([{ id: "b", url: "" }]),
    ).rejects.toThrow("Response lost");
  });
  expect(result.current.photos.map((p) => p.id)).toEqual(["b"]);
  expect(request.mock.calls[1]).toEqual([
    "/profile/photos",
    "PUT",
    { ids: ["b"], expected_ids: ["a", "b"] },
  ]);
});

it("does not turn a failed Club refresh into a known unpaid subscription", async () => {
  vi.spyOn(api, "request").mockRejectedValue(new Error("Offline"));
  const { result } = renderHook(() => useClubEntitlements(false, "likes"));
  await act(async () => {});
  expect(result.current.clubReady).toBe(false);
  expect(result.current.clubError).toBe("Offline");
});
