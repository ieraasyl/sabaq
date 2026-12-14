import { expect, test } from "vite-plus/test";
import { cn } from "cn";
import { cn as projectCn } from "./utils";

test("vendored components use the project's class merge tables", () => {
  expect(cn).toBe(projectCn);
  expect(cn("font-heading font-medium", "font-semibold")).toBe("font-heading font-semibold");
  expect(cn("w-fit rounded-4xl", "w-full rounded-xl")).toBe("w-full rounded-xl");
});
