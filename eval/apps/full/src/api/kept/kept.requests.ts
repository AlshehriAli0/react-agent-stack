import { publicApi } from "@/api/lib/client";
import type { KeptListItem, KeptSyncResult, RemoteCartList } from "./kept.types";

interface SyncKeptListInput {
  ids: string[];
  signal?: AbortSignal;
}

// why: this app has no account system, so there is nowhere real to save a kept
// list server-side. Posting it to a fixed demo cart is the stand-in for "an
// endpoint that stores it" — a genuine network round trip that can succeed or
// fail, which is the part this app has to react to.
export const syncKeptList = ({ ids, signal }: SyncKeptListInput) =>
  publicApi.post<KeptSyncResult>(
    "/carts/add",
    { userId: 1, products: ids.map(id => ({ id: Number(id), quantity: 1 })) },
    { signal },
  );

// why: reads back the same fixed demo cart `syncKeptList` writes to — the
// stand-in for "what the server currently has", fetched once at launch to
// reconcile against whatever this device kept locally.
export const fetchKeptList = async (signal?: AbortSignal): Promise<KeptListItem[]> => {
  const { carts } = await publicApi.get<RemoteCartList>("/carts/user/1", { signal });
  const products = carts[0]?.products ?? [];
  return products.map(product => ({
    id: String(product.id),
    title: product.title,
    price: product.price,
    thumbnail: product.thumbnail,
  }));
};
