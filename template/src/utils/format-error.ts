export const formatError = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (typeof error !== "object" || error === null) return "Something went wrong";
  if ("message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "Something went wrong";
};
