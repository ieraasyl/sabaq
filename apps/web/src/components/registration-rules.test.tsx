import { render } from "@testing-library/react";
import { expect, test, vi } from "vite-plus/test";
import { courseDirectory } from "@/lib/course-directory";
import RegistrationRules from "./registration-rules";

const term = "spring-2027";
const course = { id: "TEST", code: "TEST", title: "Test", credits: 6, us: 3, sections: [] };
const visit = vi.fn();

function directory(fields: Array<string>) {
  return courseDirectory(term, [course], {
    TEST: [{ context: "School", page: 3, fields }],
  });
}

test("blank fields are omitted without renumbering priorities", () => {
  const fields = ["A AND B", "", "", "", "Program", "", ""];
  const view = render(
    <RegistrationRules course={course} directory={directory(fields)} visit={visit} />,
  );
  expect(view.getByText("A AND B")).toBeTruthy();
  expect(view.queryByText("Corequisites")).toBeNull();
  expect(view.queryByText("Priority 1")).toBeNull();
  expect(view.getByText("Priority 2")).toBeTruthy();
  expect(view.queryByText("You")).toBeNull();
  expect(view.queryByText(/School|PDF p\./)).toBeNull();
});

test.each(["Needs review", "No matching group"] as const)(
  "%s explains the result without marking a group",
  (label) => {
    const explanation = "Check your program and year.";
    const view = render(
      <RegistrationRules
        course={course}
        visit={visit}
        priority={{ label, explanation }}
        directory={directory(["", "", "", "SCAI", "", "", ""])}
      />,
    );
    expect(view.getByText(label)).toBeTruthy();
    expect(view.getByText(explanation)).toBeTruthy();
    expect(view.getByText("Priority 1")).toBeTruthy();
    expect(view.queryByText("You")).toBeNull();
    expect(view.container.querySelector("strong")).toBeNull();
  },
);

test("permission instructions are never presented as a first priority group", () => {
  const permission = "Instructor's Permission Required. Registration through Add Course form only!";
  const view = render(
    <RegistrationRules
      course={course}
      directory={directory(["", "", "", permission, "", "", ""])}
      visit={visit}
    />,
  );
  expect(view.getByText("Permission required")).toBeTruthy();
  expect(view.queryByText("Priority 1")).toBeNull();
  expect(view.queryByText(/requirements report|page 3/i)).toBeNull();
});
