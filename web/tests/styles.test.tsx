import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import { ClubPanel } from "../src/dating/Club";
import { emptyClub, type ClubState } from "../src/dating/clubModel";
import { ProfileSurface } from "../src/dating/ProfileSurface";

it("saves a background without a plate and shares its palette and emoji across surfaces", async () => {
  function Harness() {
    const [club, setClub] = useState<ClubState>({ ...emptyClub, active: true });
    return (
      <>
        <ClubPanel preview value={club} onChange={setClub} onClose={() => {}} />
        <ProfileSurface appearance={club.style} className="own-profile">
          Моя анкета
        </ProfileSurface>
        <ProfileSurface appearance={club.style} className="discovery-card">
          Анкета в знакомствах
        </ProfileSurface>
      </>
    );
  }
  const { container } = render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Изумруд" }));
  fireEvent.click(screen.getByRole("button", { name: "Эмодзи", exact: true }));
  fireEvent.change(screen.getByLabelText("Эмодзи для узора"), {
    target: { value: "👩🏽‍🎓" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Сохранить оформление" }));
  await screen.findByText("Оформление сохранено");
  for (const name of ["own-profile", "discovery-card"]) {
    const surface = container.querySelector(`.${name}`)!;
    expect(surface.getAttribute("data-palette")).toBe("emerald");
    expect(surface.getAttribute("data-pattern")).toBe("emoji");
    expect(surface.querySelector(".pattern-emoji")?.textContent).toContain(
      "👩🏽‍🎓",
    );
  }
  expect(
    (screen.getByLabelText("Номер Club") as HTMLInputElement).disabled,
  ).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Бургунди" }));
  fireEvent.click(screen.getByRole("button", { name: "Ар-деко" }));
  fireEvent.click(screen.getByRole("button", { name: "Сохранить оформление" }));
  await waitFor(() =>
    expect(
      container.querySelector(".own-profile")?.getAttribute("data-pattern"),
    ).toBe("deco"),
  );
});
