export interface Post {
  id: string;
  title: string;
  body: string;
  createdAt: string;
}

export type CreatePostInput = Pick<Post, "title" | "body">;
