import { createFileRoute } from "@tanstack/react-router";
import { catalogQuery } from "@/lib/catalog";
import { Planner } from "@/components/planner";
import { activeTerm } from "@/lib/storage";
export const Route = createFileRoute("/")({
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(catalogQuery(activeTerm()));
  },
  component: () => <Planner />,
});
