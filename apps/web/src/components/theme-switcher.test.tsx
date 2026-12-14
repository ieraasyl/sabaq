import userEvent from "@testing-library/user-event";
import { createAgent } from "@ui-sdk/react/agent";
import { act, fireEvent, render, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { useTheme } from "@/hooks/use-theme";
import { ThemeSwitcher } from "./theme-switcher";

const dark = () => document.documentElement.classList.contains("dark");

afterEach(() => {
  document.documentElement.classList.remove("dark");
  vi.restoreAllMocks();
});

test("the theme button cycles through light, dark and system across reloads", () => {
  const view = render(<ThemeSwitcher />);
  const trigger = view.getByRole("button", { name: "Theme: system. Switch to light" });
  fireEvent.click(trigger);
  expect(dark()).toBe(false);
  expect(trigger.getAttribute("aria-label")).toBe("Theme: light. Switch to dark");
  fireEvent.click(trigger);
  expect(dark()).toBe(true);
  view.unmount();
  document.documentElement.classList.remove("dark");
  const reload = render(<ThemeSwitcher />);
  expect(dark()).toBe(true);
  fireEvent.click(reload.getByRole("button", { name: "Theme: dark. Switch to system" }));
  expect(localStorage.getItem("sabaq.theme")).toBe("system");
  expect(dark()).toBe(false);
});

test("system follows device changes and explicit choices sync across tabs", () => {
  const media = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal("matchMedia", () => media);
  const { result } = renderHook(useTheme);
  expect(dark()).toBe(true);
  media.matches = false;
  media.dispatchEvent(new Event("change"));
  expect(dark()).toBe(false);
  act(() => result.current.chooseTheme("light"));
  media.matches = true;
  media.dispatchEvent(new Event("change"));
  expect(dark()).toBe(false);
  localStorage.setItem("sabaq.theme", "dark");
  fireEvent(window, new StorageEvent("storage", { key: "sabaq.theme" }));
  expect(dark()).toBe(true);
  localStorage.clear();
  fireEvent(window, new StorageEvent("storage"));
  expect(result.current.theme).toBe("system");
});

test("theme remains usable when browser storage is blocked", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw Error();
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw Error();
  });
  const { result } = renderHook(useTheme);
  expect(result.current.theme).toBe("system");
  act(() => result.current.chooseTheme("dark"));
  expect(dark()).toBe(true);
});

test("an agent can find and cycle the theme by name", async () => {
  const agent = createAgent();
  render(<ThemeSwitcher />);
  for (const option of ["light", "dark", "system"]) {
    const controls = agent
      .snapshot()
      .filter((entry) => !entry.offPage && entry.component !== "more");
    expect(controls).toHaveLength(1);
    expect(controls[0].label).toContain("Switch to " + option);
    await act(async () => {
      const result = await agent.act({ steps: [{ ref: "Switch to " + option, action: "press" }] });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(localStorage.getItem("sabaq.theme")).toBe(option);
  }
});

test("Tab reaches the theme button and Enter and Space keep focus while cycling", async () => {
  const user = userEvent.setup();
  const view = render(<ThemeSwitcher />);
  const button = view.getByRole("button", { name: "Theme: system. Switch to light" });
  await user.tab();
  expect(document.activeElement).toBe(button);
  await user.keyboard("{Enter}");
  expect(localStorage.getItem("sabaq.theme")).toBe("light");
  expect(document.activeElement).toBe(button);
  await user.keyboard(" ");
  expect(dark()).toBe(true);
  expect(document.activeElement).toBe(button);
});
