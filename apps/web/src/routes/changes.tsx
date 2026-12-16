import { createFileRoute } from "@tanstack/react-router";
import { CatalogChanges } from "@/components/catalog-changes";
import { changesQuery } from "@/lib/queries";
import { initial, restore } from "@/lib/storage";

function activeTerm() {
  const { plans, active } = restore() ?? initial;
  return plans[active].term;
}
export const Route = createFileRoute("/changes")({
  loader: ({ context }) => {
    const term = activeTerm();
    void context.queryClient.prefetchInfiniteQuery(changesQuery(term));
    return term;
  },
  component: Changes,
});
function Changes() {
  return <CatalogChanges term={Route.useLoaderData()} />;
}
