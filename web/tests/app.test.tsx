import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { DatingHub } from "../src/dating/DatingHub";
import { apiDatingGateway } from "../src/dating/gateway";
import * as api from "../src/api";
import { demoPeople } from "../src/dating/demo";
import { emptyClub } from "../src/dating/clubModel";

const click = async (name: string) => {
  await act(async () =>
    fireEvent.click(screen.getByRole("button", { name, exact: true })),
  );
};
afterEach(() => {
  vi.unstubAllGlobals();
});

it("completes preview registration, navigates photos, matches and sends a message", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("createImageBitmap", async () => ({
    width: 2,
    height: 2,
    close() {},
  }));
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
  const network = vi.fn();
  vi.stubGlobal("fetch", network);
  render(<App preview />);
  await click("Начать знакомство");
  fireEvent.change(screen.getByLabelText("Имя"), { target: { value: "Тест" } });
  fireEvent.change(screen.getByLabelText("Возраст"), {
    target: { value: "22" },
  });
  await click("Продолжить");
  fireEvent.change(screen.getByLabelText("Университет"), {
    target: { value: "МГИМО" },
  });
  fireEvent.change(screen.getByLabelText("Курс"), { target: { value: "4" } });
  fireEvent.click(screen.getByRole("radio", { name: "Магистратура" }));
  expect((screen.getByLabelText("Курс") as HTMLSelectElement).value).toBe("1");
  await click("Продолжить");
  const photo = new File(["test image"], "test.png", { type: "image/png" });
  await act(async () =>
    fireEvent.change(screen.getByLabelText("Добавить документ"), {
      target: { files: [photo] },
    }),
  );
  await click("Отправить на проверку");
  fireEvent.click(screen.getByText("Посмотреть варианты в демо"));
  await click("Проверка пройдена");
  await click("Продолжить");
  await click("Продолжить");
  expect(screen.getByRole("alert").textContent).toContain("фотографию");
  await act(async () =>
    fireEvent.change(screen.getByLabelText("Добавить фотографии"), {
      target: { files: [photo] },
    }),
  );
  await click("Продолжить");
  await click("Продолжить");
  await click("Продолжить");
  await click("Продолжить");
  await click("Готово");
  expect(await screen.findByText("Анна, 21")).toBeTruthy();
  await click("Профиль");
  await click("Оформление MSMA Club");
  await click("Демо: примерить Club бесплатно");
  await click("Бургунди");
  await click("Стёжка");
  await click("Сохранить оформление");
  await click("Закрыть");
  expect(
    document.querySelector(".profile-card")?.getAttribute("data-palette"),
  ).toBe("burgundy");
  await click("Знакомства");
  expect(
    document.querySelector(".discovery-surface")?.getAttribute("data-palette"),
  ).toBe("blush");
  await click("Профиль");
  expect(
    document.querySelector(".profile-card")?.getAttribute("data-pattern"),
  ).toBe("quilt");
  await click("Знакомства");
  await click("Следующее фото");
  expect(screen.getByLabelText("Фото 2 из 3")).toBeTruthy();
  expect(screen.getByText("Анна, 21")).toBeTruthy();
  await click("Лайк");
  expect(screen.getByRole("dialog")).toBeTruthy();
  await click("Продолжить знакомства");
  await click("Чаты");
  fireEvent.click(screen.getByText("Анна").closest("button")!);
  await screen.findByLabelText("Сообщение");
  fireEvent.change(screen.getByLabelText("Сообщение"), {
    target: { value: "Привет из теста" },
  });
  await click("Отправить сообщение");
  expect(screen.getByText("Привет из теста")).toBeTruthy();
  expect(network).not.toHaveBeenCalled();
});

it("keeps an open conversation when Club refresh completes and preserves retry IDs", async () => {
  let resolveClub!: (value: typeof emptyClub) => void;
  vi.spyOn(api, "request").mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveClub = resolve;
      }) as never,
  );
  const chat = {
    id: "chat-a",
    person: demoPeople[0],
    accepted: true,
    incoming: false,
    last_message: null,
  };
  vi.spyOn(apiDatingGateway, "chats").mockResolvedValue({
    items: [chat],
    next_cursor: null,
  });
  vi.spyOn(apiDatingGateway, "messages").mockResolvedValue({
    items: [],
    has_more: false,
    accepted: true,
    incoming: false,
  });
  const send = vi
    .spyOn(apiDatingGateway, "send")
    .mockRejectedValueOnce(new Error("Slow network"))
    .mockResolvedValue({ id: 1 });
  render(<DatingHub active="chats" preview={false} onBusy={() => {}} />);
  await waitFor(() => expect(screen.getByText("Анна")).toBeTruthy());
  fireEvent.click(screen.getByText("Анна").closest("button")!);
  await screen.findByLabelText("Сообщение");
  await act(async () => resolveClub({ ...emptyClub, active: true }));
  expect(screen.getByLabelText("Сообщение")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Сообщение"), {
    target: { value: "Привет" },
  });
  await click("Отправить сообщение");
  expect(screen.getByRole("alert").textContent).toContain("Slow network");
  await click("Отправить сообщение");
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[0][1].client_id).toBe(send.mock.calls[1][1].client_id);
});
