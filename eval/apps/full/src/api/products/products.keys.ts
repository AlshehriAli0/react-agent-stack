import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { fetchProduct, fetchProductsByCategory, fetchProductsPage } from "./products.requests";

const PAGE_SIZE = 24;
const RELATED_LIMIT = 12;

export const productQueries = {
  all: () => ["products"] as const,

  details: () => [...productQueries.all(), "detail"] as const,

  detail: (id: string) =>
    queryOptions({
      queryKey: [...productQueries.details(), id],
      queryFn: ({ signal }) => fetchProduct(id, signal),
      enabled: id.length > 0,
    }),

  byCategory: (category: string) =>
    queryOptions({
      queryKey: [...productQueries.all(), "byCategory", category],
      queryFn: ({ signal }) => fetchProductsByCategory({ category, limit: RELATED_LIMIT, signal }),
      enabled: category.length > 0,
      // why: the catalog changes upstream, same as the browse list — a stale
      // "you might also like" row is worse than a brief refetch on open.
      meta: { persist: false },
    }),

  infinite: (query: string) =>
    infiniteQueryOptions({
      queryKey: [...productQueries.all(), "infinite", { query }] as const,
      initialPageParam: 0,
      queryFn: ({ pageParam, signal }) => fetchProductsPage({ limit: PAGE_SIZE, skip: pageParam, query, signal }),
      getNextPageParam: (lastPage, _pages, lastOffset) =>
        lastPage.products.length < PAGE_SIZE ? undefined : lastOffset + PAGE_SIZE,
      // why: the catalog changes upstream and a stale copy on disk would show
      // wrong prices after a restart, so the browse cache lives in memory only.
      meta: { persist: false },
    }),
};
