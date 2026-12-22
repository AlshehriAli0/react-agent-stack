// what: the API client already retries HTTP error statuses; only a request that got no answer is retried here.
import { QueryClient } from "@tanstack/react-query";

import { ApiError } from "@/api/lib/client";

export const CACHE_MAX_AGE = 1000 * 60 * 60 * 24;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: CACHE_MAX_AGE,
      retry: (failureCount, error) => failureCount < 2 && !(error instanceof ApiError),
    },
  },
});
