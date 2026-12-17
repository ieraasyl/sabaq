import { createFileRoute } from "@tanstack/react-router";
import { catalogQuery } from "@/lib/catalog";
import { Planner } from "@/components/planner";
import { restore, initial } from "@/lib/storage";
export const Route = createFileRoute("/")({
  loader: ({ context }) => {
    const { plans, active } = restore() ?? initial;
    void context.queryClient.prefetchQuery(catalogQuery(plans[active].term));
  },
  component: () => <Planner />,
});
