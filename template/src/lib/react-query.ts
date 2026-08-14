import type { UseMutationOptions } from "@tanstack/react-query";

export type QueryConfig<T extends (...args: never[]) => unknown> = Omit<ReturnType<T>, "queryKey" | "queryFn">;

export type InfiniteQueryConfig<T extends (...args: never[]) => unknown> = Omit<
  ReturnType<T>,
  "queryKey" | "queryFn" | "getNextPageParam" | "initialPageParam"
>;

export type ApiFnReturnType<Fn extends (...args: never[]) => Promise<unknown>> = Awaited<ReturnType<Fn>>;

export type MutationConfig<Fn extends (...args: never[]) => Promise<unknown>> = UseMutationOptions<
  ApiFnReturnType<Fn>,
  Error,
  Parameters<Fn>["length"] extends 0 ? void : Parameters<Fn>[0]
>;
