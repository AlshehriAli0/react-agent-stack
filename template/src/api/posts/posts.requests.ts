import { api } from "@/api/lib/client";

import type { CreatePostInput, Post } from "./posts.types";

export const fetchPosts = (signal: AbortSignal) => api.get<Post[]>("/posts", { signal });

export const fetchPost = (id: string, signal: AbortSignal) => api.get<Post>(`/posts/${id}`, { signal });

export const createPost = (input: CreatePostInput) => api.post<Post>("/posts", input);
