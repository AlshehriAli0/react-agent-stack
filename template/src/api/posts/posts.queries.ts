import { useQuery } from "@tanstack/react-query";

import type { QueryConfig } from "@/lib/react-query";

import { postQueries } from "./posts.keys";

interface UsePostsOptions {
  queryConfig?: QueryConfig<typeof postQueries.list>;
}

export const usePosts = ({ queryConfig = {} }: UsePostsOptions = {}) =>
  useQuery({ ...postQueries.list(), staleTime: 60_000, ...queryConfig });

interface UsePostOptions {
  id: string;
  queryConfig?: QueryConfig<typeof postQueries.detail>;
}

export const usePost = ({ id, queryConfig = {} }: UsePostOptions) =>
  useQuery({ ...postQueries.detail(id), ...queryConfig });
