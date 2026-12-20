import { createFileRoute } from "@tanstack/react-router";
import { CourseCatalog } from "@/components/course-catalog";
import { catalogQuery } from "@/lib/catalog";
import { activeTerm } from "@/lib/storage";

export const Route = createFileRoute("/catalog")({
  validateSearch: (search) => ({ q: typeof search.q === "string" ? search.q : undefined }),
  loader: ({ context }) => {
    const term = activeTerm();
    void context.queryClient.prefetchQuery(catalogQuery(term));
    return term;
  },
  component: CourseCatalog,
});
