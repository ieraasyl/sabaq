import { createRoot } from "react-dom/client";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { routeTree } from "./routeTree.gen";
import "./index.css";
const client = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 60_000 } } });
const router = createRouter({
  routeTree,
  defaultNotFoundComponent: () => <a href="/">Invalid link. Return to sabaq</a>,
});
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
