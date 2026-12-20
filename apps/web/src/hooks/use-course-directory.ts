import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { catalogQuery } from "@/lib/catalog";
import { courseDirectory } from "@/lib/course-directory";

export function useCourseDirectory(term: string, loadHistory: boolean) {
  const catalog = useQuery(catalogQuery(term));
  const history = useQuery({
    queryKey: ["course-history"],
    queryFn: async () => (await import("../../../../data/prerequisite-history.json")).default,
    enabled: loadHistory,
    staleTime: Infinity,
  });
  const directory = useMemo(
    () => courseDirectory(term, catalog.data?.courses ?? [], catalog.data?.rules, history.data),
    [term, catalog.data?.courses, catalog.data?.rules, history.data],
  );
  return { catalog, directory, history };
}
