export interface Paginated<T> {
  items: T[];
  page: number;
  totalPages: number;
  hasNextPage: boolean;
}

export type Identified<T> = T & { id: string };
