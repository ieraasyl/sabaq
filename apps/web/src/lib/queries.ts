import { infiniteQueryOptions, mutationOptions, queryOptions } from "@tanstack/react-query";
import type { Plan } from "@sabaq/shared";
import { api, failure } from "@/lib/api";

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

// A random identifier is only sent on share creation, never in a public plan.
function clientHeader() {
  try {
    const key = "sabaq.share-client";
    const id = localStorage.getItem(key) ?? crypto.randomUUID();
    localStorage.setItem(key, id);
    return { "X-Sabaq-Client": id };
  } catch {
    return undefined;
  }
}

export const shareMutation = mutationOptions({
  mutationFn: async ({ plan: { term, courses }, token }: { plan: Plan; token: string }) => {
    const response = await api.plans.$post(
      { json: { term, courses } },
      { headers: { ...clientHeader(), "X-Turnstile-Token": token } },
    );
    if (!response.ok) {
      throw failure(await response.json());
    }
    const { url } = await response.json();
    return new URL(new URL(url).pathname, location.origin).href;
  },
});
