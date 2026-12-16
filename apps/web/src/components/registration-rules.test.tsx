import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { expect, test } from "vite-plus/test";
import RegistrationRules from "./registration-rules";

test("blank fields are omitted without renumbering priorities", () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const term = "spring-2027";
  const id = "TEST";
  client.setQueryData(
    ["rules", term, id],
    [{ context: "School", page: 3, fields: ["A AND B", "", "", "", "Program", "", ""] }],
  );
  const view = render(
    <QueryClientProvider client={client}>
      <RegistrationRules term={term} id={id} />
    </QueryClientProvider>,
  );
  expect(view.getByText("A AND B")).toBeTruthy();
  expect(view.queryByText("Corequisites")).toBeNull();
  expect(view.queryByText("Priority 1")).toBeNull();
  expect(view.getByText("Priority 2")).toBeTruthy();
  expect(view.queryByText(/School|PDF p\./)).toBeNull();
});

test("permission instructions are never presented as a first priority group", () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const term = "spring-2027";
  client.setQueryData(
    ["rules", term, "ANT400"],
    [
      {
        page: 18,
        fields: [
          "",
          "",
          "",
          "Instructor's Permission Required. Registration through Add Course form only!",
          "",
          "",
          "",
        ],
      },
    ],
  );
  const view = render(
    <QueryClientProvider client={client}>
      <RegistrationRules term={term} id="ANT400" />
    </QueryClientProvider>,
  );
  expect(view.getByText("Permission required")).toBeTruthy();
  expect(view.queryByText("Priority 1")).toBeNull();
  expect(view.getByText(/page 18/)).toBeTruthy();
});
