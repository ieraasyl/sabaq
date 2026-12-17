import { createFileRoute } from "@tanstack/react-router";
import { catalogQuery } from "@/lib/catalog";
import { sharedPlanQuery } from "@/lib/queries";
import { Planner } from "@/components/planner";
import { Spinner } from "@/components/ui/spinner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
export const Route = createFileRoute("/s/$id")({
  loader: async ({ context, params }) => {
    const plan = await context.queryClient.fetchQuery(sharedPlanQuery(params.id));
    void context.queryClient.prefetchQuery(catalogQuery(plan.term));
    return plan;
  },
  pendingMs: 150,
  pendingMinMs: 0,
  pendingComponent: () => (
    <main className="grid min-h-dvh place-content-center">
      <Spinner />
    </main>
  ),
  errorComponent: ({ error }) => (
    <main className="grid min-h-dvh place-content-center gap-4">
      <Alert variant="destructive">
        <AlertDescription>
          {error instanceof Error ? error.message : "Unable to load shared schedule."}
        </AlertDescription>
      </Alert>
      <Button render={<a href="/" />}>My plans</Button>
    </main>
  ),
  component: Shared,
});
function Shared() {
  return <Planner shared={Route.useLoaderData()} />;
}
