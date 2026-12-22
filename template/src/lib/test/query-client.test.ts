import { describe, expect, test } from "bun:test";

import { ApiError } from "@/api/lib/client";
import { queryClient } from "@/lib/query-client";

const attemptsFor = async (failure: Error) => {
  let attempts = 0;
  await expect(
    queryClient.query({
      queryKey: [failure.name],
      queryFn: () => {
        attempts++;
        return Promise.reject(failure);
      },
      retryDelay: 0,
    })
  ).rejects.toBe(failure);
  return attempts;
};

describe("query retries", () => {
  test("an HTTP error the client already handled is not retried again", async () => {
    expect(await attemptsFor(new ApiError(503, null, "unavailable"))).toBe(1);
  });

  test("a request that got no answer is tried three times", async () => {
    expect(await attemptsFor(new TypeError("Network request failed"))).toBe(3);
  });
});
