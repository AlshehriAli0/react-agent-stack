import { publicApi } from "@/api/lib/client";
import type { Product, ProductsPage } from "./products.types";

interface FetchProductsPageInput {
  limit: number;
  skip: number;
  query: string;
  signal?: AbortSignal;
}

export const fetchProductsPage = ({ limit, skip, query, signal }: FetchProductsPageInput) => {
  const trimmed = query.trim();
  const path = trimmed.length > 0 ? "/products/search" : "/products";

  return publicApi.get<ProductsPage>(path, {
    query: { limit, skip, q: trimmed.length > 0 ? trimmed : undefined },
    signal,
  });
};

export const fetchProduct = (id: string, signal?: AbortSignal) => publicApi.get<Product>(`/products/${id}`, { signal });

interface FetchProductsByCategoryInput {
  category: string;
  limit: number;
  signal?: AbortSignal;
}

export const fetchProductsByCategory = ({ category, limit, signal }: FetchProductsByCategoryInput) =>
  publicApi.get<ProductsPage>(`/products/category/${encodeURIComponent(category)}`, { query: { limit }, signal });
