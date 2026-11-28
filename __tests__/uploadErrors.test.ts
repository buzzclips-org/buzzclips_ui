import {
  MAX_UPLOAD_BYTES,
  UploadRequestError,
  UploadTooLargeError,
  assertUploadSize,
  describeUploadError,
  extractServerMessage,
  isFileTooLarge,
  isNonRetryableUploadError,
  parseRetryAfter,
  rateLimitMessage,
  uploadErrorFromResponse,
} from "@/utility/uploadErrors";

const fakeResponse = (status: number, body: string, headers: Record<string, string> = {}) =>
  ({
    status,
    text: async () => body,
    headers: { get: (k: string) => headers[k] ?? null },
  }) as unknown as Response;

describe("size check", () => {
  it("allows exactly 2 GB and blocks anything larger", () => {
    expect(MAX_UPLOAD_BYTES).toBe(2 * 1024 ** 3);
    expect(isFileTooLarge({ size: MAX_UPLOAD_BYTES })).toBe(false);
    expect(isFileTooLarge({ size: MAX_UPLOAD_BYTES + 1 })).toBe(true);
    expect(() => assertUploadSize({ size: 10 })).not.toThrow();
    expect(() => assertUploadSize({ size: MAX_UPLOAD_BYTES + 1 })).toThrow("Max file size is 2 GB");
  });
});

describe("parseRetryAfter", () => {
  it("parses seconds and HTTP dates", () => {
    expect(parseRetryAfter("42")).toBe(42);
    expect(parseRetryAfter(" 7 ")).toBe(7);
    const now = Date.parse("2026-11-29T10:00:00Z");
    expect(parseRetryAfter("Sun, 29 Nov 2026 10:00:30 GMT", now)).toBe(30);
    expect(parseRetryAfter("Sun, 29 Nov 2026 09:00:00 GMT", now)).toBe(0);
  });
  it("ignores missing or garbage values", () => {
    expect(parseRetryAfter(null)).toBeUndefined();
    expect(parseRetryAfter(undefined)).toBeUndefined();
    expect(parseRetryAfter("")).toBeUndefined();
    expect(parseRetryAfter("soon")).toBeUndefined();
  });
});

describe("extractServerMessage", () => {
  it("reads message, then error, from JSON", () => {
    expect(extractServerMessage('{"message":" File exceeds 2 GB "}')).toBe("File exceeds 2 GB");
    expect(extractServerMessage('{"error":"Not authorized"}')).toBe("Not authorized");
    expect(extractServerMessage('{"status":500}')).toBeUndefined();
    expect(extractServerMessage("null")).toBeUndefined();
  });
  it("uses short plain text but not HTML or empty bodies", () => {
    expect(extractServerMessage("File not found")).toBe("File not found");
    expect(extractServerMessage("<html>oops</html>")).toBeUndefined();
    expect(extractServerMessage("x".repeat(201))).toBeUndefined();
    expect(extractServerMessage("   ")).toBeUndefined();
  });
});

describe("uploadErrorFromResponse", () => {
  it("keeps status, server message and Retry-After", async () => {
    const err = await uploadErrorFromResponse(
      fakeResponse(429, '{"message":"Rate limited"}', { "Retry-After": "12" }),
      "Complete failed"
    );
    expect(err).toBeInstanceOf(UploadRequestError);
    expect(err.status).toBe(429);
    expect(err.serverMessage).toBe("Rate limited");
    expect(err.retryAfterSeconds).toBe(12);
    expect(err.message).toBe('Complete failed: 429 - {"message":"Rate limited"}');
  });
  it("copes with an unreadable body", async () => {
    const res = { status: 500, text: () => Promise.reject(new Error("x")), headers: { get: () => null } };
    const err = await uploadErrorFromResponse(res as unknown as Response, "L");
    expect(err.serverMessage).toBeUndefined();
    expect(err.retryAfterSeconds).toBeUndefined();
  });
});

describe("describeUploadError", () => {
  it("shows the 2 GB size message for the size check", () => {
    expect(describeUploadError(new UploadTooLargeError())).toBe("Max file size is 2 GB");
  });

  it("shows the server's message for size, not-found and not-authorized errors", () => {
    for (const [status, message] of [
      [400, "File exceeds the 2 GB limit and was deleted"],
      [404, "Uploaded file not found"],
      [403, "Not authorized to complete this upload"],
    ] as const) {
      expect(describeUploadError(new UploadRequestError({ status, message: "raw", serverMessage: message }))).toBe(message);
    }
    expect(describeUploadError(new UploadRequestError({ status: 500, message: "raw" }))).toBeUndefined();
  });

  it("shows the rate-limit message using Retry-After", () => {
    expect(describeUploadError(new UploadRequestError({ status: 429, message: "x", retryAfterSeconds: 17 }))).toBe(
      "Too many uploads, try again in 17 seconds."
    );
    expect(describeUploadError(new UploadRequestError({ status: 429, message: "x" }))).toBe(
      "Too many uploads, try again in 60 seconds."
    );
    expect(rateLimitMessage(3)).toBe("Too many uploads, try again in 3 seconds.");
    expect(rateLimitMessage(1)).toBe("Too many uploads, try again in 1 second.");
  });

  it("handles axios errors from the legacy path", () => {
    expect(describeUploadError({ response: { status: 429, headers: { "retry-after": "9" } } })).toBe(
      "Too many uploads, try again in 9 seconds."
    );
    expect(describeUploadError({ response: { status: 429, headers: { "Retry-After": 4 } } })).toBe(
      "Too many uploads, try again in 4 seconds."
    );
    expect(describeUploadError({ response: { status: 429 } })).toBe("Too many uploads, try again in 60 seconds.");
    expect(describeUploadError({ response: { status: 413, data: { message: "Too big" } } })).toBe("Too big");
    expect(describeUploadError({ response: { status: 400, data: '{"message":"Bad file"}' } })).toBe("Bad file");
    expect(describeUploadError({ response: { status: 500, data: {} } })).toBeUndefined();
    expect(describeUploadError(new Error("Network Error"))).toBeUndefined();
    expect(describeUploadError(null)).toBeUndefined();
  });
});

describe("isNonRetryableUploadError", () => {
  it("treats the size check and 4xx responses as final", () => {
    expect(isNonRetryableUploadError(new UploadTooLargeError())).toBe(true);
    expect(isNonRetryableUploadError(new UploadRequestError({ status: 429, message: "" }))).toBe(true);
    expect(isNonRetryableUploadError(new UploadRequestError({ status: 403, message: "" }))).toBe(true);
    expect(isNonRetryableUploadError(new UploadRequestError({ status: 502, message: "" }))).toBe(false);
    expect(isNonRetryableUploadError(new Error("Network Error"))).toBe(false);
  });
});
