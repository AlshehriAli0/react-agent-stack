import { queryOptions } from "@tanstack/react-query";

import { fetchPost, fetchPosts } from "./posts.requests";

export const postQueries = {
  all: () => ["posts"] as const,

  lists: () => [...postQueries.all(), "list"] as const,
  details: () => [...postQueries.all(), "detail"] as const,

  list: () =>
    queryOptions({
      queryKey: postQueries.lists(),
      queryFn: fetchPosts,
    }),

  detail: (id: string) =>
    queryOptions({
      queryKey: [...postQueries.details(), id],
      queryFn: () => fetchPost(id),
      enabled: id.length > 0,
    }),
};
