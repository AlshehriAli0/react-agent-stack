import { api } from "@/api/lib/client";

import type { CreatePostInput, Post } from "./posts.types";

export const fetchPosts = () => api.get<Post[]>("/posts");

export const fetchPost = (id: string) => api.get<Post>(`/posts/${id}`);

export const createPost = (input: CreatePostInput) => api.post<Post>("/posts", input);
