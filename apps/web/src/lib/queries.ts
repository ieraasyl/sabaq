import { infiniteQueryOptions, mutationOptions, queryOptions } from "@tanstack/react-query";
import type { Plan } from "@sabaq/shared";
import { api, failure } from "@/lib/api";

export const termsQuery = queryOptions({
  queryKey: ["terms"],
  refetchInterval: 5 * 60_000,
  queryFn: async () => {
    const response = await api.terms.$get();
    if (!response.ok) {
      throw Error("Unable to load catalog dates");
    }
    return response.json();
  },
});
export function changesQuery(term: string) {
  return infiniteQueryOptions({
    queryKey: ["changes", term],
    initialPageParam: "",
    queryFn: async ({ pageParam }) => {
      const response = await api.changes[":term"].$get({
        param: { term },
        query: { before: pageParam },
      });
      if (!response.ok) {
        throw Error("Unable to load catalog changes");
      }
      return response.json();
    },
    getNextPageParam: (page) => page.next,
  });
}
export function catalogQuery(term: string) {
  return queryOptions({
    queryKey: ["catalog", term],
    queryFn: async () => {
      const response = await api.catalog[":term"].$get({ param: { term } });
      if (!response.ok) {
        throw Error("Unable to load courses");
      }
      return response.json();
    },
  });
}
export function rulesQuery(term: string, id: string) {
  return queryOptions({
    queryKey: ["rules", term, id],
    queryFn: async () => {
      const response = await api.rules[":term"][":id"].$get({ param: { term, id } });
      if (!response.ok) {
        throw Error("Unable to load rules");
      }
      return response.json();
    },
  });
}

export function sharedPlanQuery(id: string) {
  return queryOptions({
    queryKey: ["share", id],
    retry: false,
    staleTime: 0,
    queryFn: async () => {
      const response = await api.plans[":id"].$get({ param: { id } });
      if (!response.ok) {
        throw failure(await response.json());
      }
      return response.json();
    },
  });
}

export const shareMutation = mutationOptions({
  mutationFn: async ({ term, courses }: Plan) => {
    const response = await api.plans.$post({ json: { term, courses } });
    if (!response.ok) {
      throw failure(await response.json());
    }
    const { url } = await response.json();
    return new URL(new URL(url).pathname, location.origin).href;
  },
});
