import { useMutation } from "@tanstack/react-query";
import type { MutationConfig } from "@/lib/react-query";
import { syncKeptList } from "./kept.requests";

interface UseSyncKeptListOptions {
  mutationConfig?: MutationConfig<typeof syncKeptList>;
}

export const useSyncKeptList = ({ mutationConfig }: UseSyncKeptListOptions = {}) =>
  useMutation({ retry: false, ...mutationConfig, mutationFn: syncKeptList });
