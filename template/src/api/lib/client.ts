const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? "";

const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_RETRIES = 2;
const BACKOFF_BASE_MS = 300;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type TokenProvider = () => string | null | Promise<string | null>;

let readToken: TokenProvider = () => null;

export const setTokenProvider = (provider: TokenProvider) => {
  readToken = provider;
};

export interface RequestOptions<T> {
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  headers?: Record<string, string>;
  auth?: boolean;
  timeoutMs?: number;
  retries?: number;
  signal?: AbortSignal;
  parse?: (data: unknown) => T;
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });

const backoffDelay = (attempt: number) =>
  Math.min(2 ** attempt, 32) * BACKOFF_BASE_MS + Math.random() * BACKOFF_BASE_MS;

const isWorthRetrying = (status: number) => status === 429 || (status >= 500 && status < 600);

const isIdempotent = (method: string) => method !== "POST" && method !== "PATCH";

const toUrl = (target: string) => {
  try {
    return new URL(target);
  } catch {
    throw new Error(
      `"${target}" is not a URL a request can be sent to. Set EXPO_PUBLIC_API_URL in .env to your API's origin, then restart Metro with \`bun start\`.`
    );
  }
};

const buildUrl = (path: string, query: RequestOptions<unknown>["query"]) => {
  const url = toUrl(path.startsWith("http") ? path : `${BASE_URL}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  return url.toString();
};

const readBody = async (response: Response): Promise<unknown> => {
  if (response.status === 204) return null;

  const text = await response.text();
  if (text === "") return null;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const messageFrom = (body: unknown, fallback: string) => {
  if (typeof body !== "object" || body === null) return fallback;
  if ("message" in body && typeof body.message === "string") {
    return body.message;
  }
  return fallback;
};

const sendWithRetry = async (
  url: string,
  init: RequestInit & { signal: AbortSignal },
  retries: number,
  attempt = 0
): Promise<unknown> => {
  const response = await fetch(url, init);

  if (response.ok) return readBody(response);

  if (isWorthRetrying(response.status) && attempt < retries) {
    await sleep(backoffDelay(attempt), init.signal);
    return sendWithRetry(url, init, retries, attempt + 1);
  }

  const body = await readBody(response);
  throw new ApiError(response.status, body, messageFrom(body, `${init.method ?? "GET"} ${url} failed`));
};

const request = async <T>(method: string, path: string, options: RequestOptions<T> = {}): Promise<T> => {
  const { body, query, headers, auth = true, timeoutMs = DEFAULT_TIMEOUT_MS, signal } = options;
  const retries = options.retries ?? (isIdempotent(method) ? MAX_RETRIES : 0);

  const token = auth ? await readToken() : null;

  const data = await sendWithRetry(
    buildUrl(path, query),
    {
      method,
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    retries
  );

  return options.parse ? options.parse(data) : (data as T);
};

export const api = {
  get: <T>(path: string, options?: RequestOptions<T>) => request<T>("GET", path, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions<T>) =>
    request<T>("POST", path, { ...options, body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions<T>) => request<T>("PUT", path, { ...options, body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions<T>) =>
    request<T>("PATCH", path, { ...options, body }),
  delete: <T>(path: string, options?: RequestOptions<T>) => request<T>("DELETE", path, options),
};

export const publicApi = {
  get: <T>(path: string, options?: RequestOptions<T>) => request<T>("GET", path, { ...options, auth: false }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions<T>) =>
    request<T>("POST", path, { ...options, body, auth: false }),
};
