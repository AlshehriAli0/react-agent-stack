import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { MutationConfig } from "@/lib/react-query";

import { postQueries } from "./posts.keys";
import { createPost } from "./posts.requests";

interface UseCreatePostOptions {
  mutationConfig?: MutationConfig<typeof createPost>;
}

export const useCreatePost = ({ mutationConfig }: UseCreatePostOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...rest } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (...args) => {
      void queryClient.invalidateQueries({ queryKey: postQueries.lists() });
      onSuccess?.(...args);
    },
    ...rest,
    mutationFn: createPost,
  });
};
