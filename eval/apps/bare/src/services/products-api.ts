export type Product = {
  id: number;
  title: string;
  price: number;
  thumbnail: string;
  images: string[];
  description: string;
  category: string;
  brand?: string;
  rating: number;
};

type DummyJsonProduct = {
  id: number;
  title: string;
  price: number;
  thumbnail: string;
  images: string[];
  description: string;
  category: string;
  brand?: string;
  rating: number;
};

type DummyJsonResponse = {
  products: DummyJsonProduct[];
  total: number;
};

const BASE_URL = 'https://dummyjson.com/products';
const FIELDS = 'id,title,price,thumbnail,images,description,category,brand,rating';

function toProduct(raw: DummyJsonProduct): Product {
  return {
    id: raw.id,
    title: raw.title,
    price: raw.price,
    thumbnail: raw.thumbnail,
    images: raw.images?.length ? raw.images : [raw.thumbnail],
    description: raw.description,
    category: raw.category,
    brand: raw.brand,
    rating: raw.rating,
  };
}

/**
 * dummyjson returns the whole catalog (~194 items) with limit=0. We load it in one
 * shot so search/list/grid can all share one in-memory array with no further
 * network round-trips — see the "products cache" decision in the project notes.
 */
export async function fetchAllProducts(signal?: AbortSignal): Promise<Product[]> {
  const url = `${BASE_URL}?limit=0&select=${FIELDS}`;
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Failed to load products (${response.status})`);
  }
  const data = (await response.json()) as DummyJsonResponse;
  return data.products.map(toProduct);
}
