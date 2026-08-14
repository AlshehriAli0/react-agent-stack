import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { InfiniteQueryConfig, QueryConfig } from "@/lib/react-query";
import { productQueries } from "./products.keys";

interface UseInfiniteProductsOptions {
  query?: string;
  queryConfig?: InfiniteQueryConfig<typeof productQueries.infinite>;
}

export const useInfiniteProducts = ({ query = "", queryConfig = {} }: UseInfiniteProductsOptions = {}) =>
  useInfiniteQuery({
    ...productQueries.infinite(query),
    gcTime: 0,
    placeholderData: keepPreviousData,
    ...queryConfig,
  });

interface UseProductOptions {
  id: string;
  queryConfig?: QueryConfig<typeof productQueries.detail>;
}

export const useProduct = ({ id, queryConfig = {} }: UseProductOptions) =>
  useQuery({ ...productQueries.detail(id), ...queryConfig });

interface UseRelatedProductsOptions {
  category: string;
  queryConfig?: QueryConfig<typeof productQueries.byCategory>;
}

export const useRelatedProducts = ({ category, queryConfig = {} }: UseRelatedProductsOptions) =>
  useQuery({ ...productQueries.byCategory(category), staleTime: 60_000, ...queryConfig });
