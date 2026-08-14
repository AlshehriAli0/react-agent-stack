export interface KeptSyncResult {
  id: number;
  total: number;
  totalProducts: number;
}

export interface KeptListItem {
  id: string;
  title: string;
  price: number;
  thumbnail: string;
}

// why: the same demo cart stands in for "the server's kept list" on the way
// out (kept.requests.ts syncKeptList) and on the way in here — a real
// products cart from dummyjson, reshaped to look like nothing more than a
// list of kept items.
export interface RemoteCartProduct {
  id: number;
  title: string;
  price: number;
  thumbnail: string;
}

export interface RemoteCart {
  id: number;
  products: RemoteCartProduct[];
}

export interface RemoteCartList {
  carts: RemoteCart[];
}
