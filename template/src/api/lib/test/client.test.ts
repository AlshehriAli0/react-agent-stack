import { afterAll, afterEach, describe, expect, spyOn, test } from "bun:test";

import { api } from "@/api/lib/client";

const URL = "https://api.example.test/posts";

const unavailable = () => new Response(null, { status: 503 });

const fetchSpy = spyOn(globalThis, "fetch");

afterEach(() => {
  fetchSpy.mockReset();
});

afterAll(() => {
  fetchSpy.mockRestore();
});

describe("retries", () => {
  test("a GET answered 503 is sent again", async () => {
    fetchSpy.mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(Response.json(["post"]));

    const posts = await api.get<string[]>(URL);

    expect(posts).toEqual(["post"]);
  });

  test("a GET that keeps failing stops once its retries are spent", async () => {
    fetchSpy.mockResolvedValue(unavailable());

    await expect(api.get(URL, { retries: 1 })).rejects.toMatchObject({ status: 503 });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  test("a GET answered 404 is not sent again", async () => {
    fetchSpy.mockResolvedValue(new Response(null, { status: 404 }));

    await expect(api.get(URL)).rejects.toMatchObject({ status: 404 });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["POST", () => api.post(URL, { title: "a" })],
    ["PATCH", () => api.patch(URL, { title: "a" })],
  ])("a %s answered 503 is sent once, so a write is never repeated", async (_method, send) => {
    fetchSpy.mockResolvedValue(unavailable());

    await expect(send()).rejects.toMatchObject({ status: 503 });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test("aborting during the backoff ends the request without another attempt", async () => {
    const controller = new AbortController();
    fetchSpy.mockResolvedValue(unavailable());
    setTimeout(() => {
      controller.abort(new Error("left the screen"));
    }, 10);

    await expect(api.get(URL, { signal: controller.signal })).rejects.toThrow("left the screen");

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
