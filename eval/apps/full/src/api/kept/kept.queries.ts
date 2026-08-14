import { useQuery } from "@tanstack/react-query";
import type { QueryConfig } from "@/lib/react-query";
import { keptQueries } from "./kept.keys";

interface UseRemoteKeptListOptions {
  queryConfig?: QueryConfig<typeof keptQueries.remote>;
}

export const useRemoteKeptList = ({ queryConfig = {} }: UseRemoteKeptListOptions = {}) =>
  useQuery({ ...keptQueries.remote(), gcTime: 0, retry: false, ...queryConfig });
