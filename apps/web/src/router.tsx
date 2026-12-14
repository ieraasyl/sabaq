import { createRouter } from "@tanstack/react-router";
import { QueryClient } from "@tanstack/react-query";
import { routeTree } from "./routeTree.gen";
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 60_000 } },
});

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreloadStaleTime: 0,
  defaultNotFoundComponent: () => <a href="/">Invalid link. Return to sabaq</a>,
});
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
