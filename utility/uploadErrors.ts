/**
 * Errors and user-facing messages for the video upload flow.
 *
 * The backend rejects uploads over 2 GB, completes only keys under `uploads/<uid>/`
 * (403 otherwise) and rate-limits uploads to 10 per minute per user (429 + Retry-After).
 */

/** Hard upload limit enforced by the backend: 2 GiB. */
export const MAX_UPLOAD_BYTES = 2 * 1024 ** 3;
export const MAX_UPLOAD_SIZE_LABEL = "2 GB";
export const MAX_UPLOAD_SIZE_MESSAGE = `Max file size is ${MAX_UPLOAD_SIZE_LABEL}`;

/** Seconds to suggest when a 429 arrives without a usable Retry-After header (limit is per minute). */
const DEFAULT_RETRY_AFTER_SECONDS = 60;

export class UploadRequestError extends Error {
  readonly status: number;
  /** The `message` field of the server's JSON error body, if any. */
  readonly serverMessage?: string;
  /** Seconds from the Retry-After header (429 responses). */
  readonly retryAfterSeconds?: number;

  constructor(opts: { status: number; message: string; serverMessage?: string; retryAfterSeconds?: number }) {
    super(opts.message);
    this.name = "UploadRequestError";
    this.status = opts.status;
    this.serverMessage = opts.serverMessage;
    this.retryAfterSeconds = opts.retryAfterSeconds;
  }
}

/** Thrown before any network call when the file is over the size limit. */
export class UploadTooLargeError extends Error {
  constructor() {
    super(MAX_UPLOAD_SIZE_MESSAGE);
    this.name = "UploadTooLargeError";
  }
}

export function isFileTooLarge(file: { size: number }): boolean {
  return file.size > MAX_UPLOAD_BYTES;
}

export function assertUploadSize(file: { size: number }): void {
  if (isFileTooLarge(file)) throw new UploadTooLargeError();
}

/** Parses a Retry-After header (delta-seconds or HTTP-date) into whole seconds. */
export function parseRetryAfter(value: string | null | undefined, now = Date.now()): number | undefined {
  if (value == null || value.trim() === "") return undefined;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, Math.ceil((date - now) / 1000));
}

/** Pulls `message` out of a JSON error body; falls back to short plain text. */
export function extractServerMessage(body: string): string | undefined {
  const text = body.trim();
  if (!text) return undefined;
  try {
    const json = JSON.parse(text);
    if (json && typeof json.message === "string" && json.message.trim()) return json.message.trim();
    if (json && typeof json.error === "string" && json.error.trim()) return json.error.trim();
    return undefined;
  } catch {
    return text.length <= 200 && !text.startsWith("<") ? text : undefined;
  }
}

/** Builds an UploadRequestError from a failed fetch Response. */
export async function uploadErrorFromResponse(res: Response, label: string): Promise<UploadRequestError> {
  const body = await res.text().catch(() => "");
  return new UploadRequestError({
    status: res.status,
    message: `${label}: ${res.status} - ${body}`,
    serverMessage: extractServerMessage(body),
    retryAfterSeconds: parseRetryAfter(res.headers?.get?.("Retry-After")),
  });
}

export function rateLimitMessage(retryAfterSeconds?: number): string {
  const seconds = retryAfterSeconds ?? DEFAULT_RETRY_AFTER_SECONDS;
  return `Too many uploads, try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`;
}

interface AxiosLikeError {
  response?: { status?: number; headers?: Record<string, unknown>; data?: unknown };
}

/**
 * Turns an upload error into the message to show the user, or `undefined`
 * when there is nothing more specific than a generic failure.
 * Handles our own errors and axios errors from the legacy multipart path.
 */
export function describeUploadError(err: unknown): string | undefined {
  if (err instanceof UploadTooLargeError) return err.message;
  if (err instanceof UploadRequestError) {
    if (err.status === 429) return rateLimitMessage(err.retryAfterSeconds);
    return err.serverMessage;
  }
  const res = (err as AxiosLikeError | null)?.response;
  if (res?.status) {
    if (res.status === 429) {
      const header = res.headers?.["retry-after"] ?? res.headers?.["Retry-After"];
      return rateLimitMessage(parseRetryAfter(header == null ? undefined : String(header)));
    }
    const data = res.data;
    if (typeof data === "string") return extractServerMessage(data);
    if (data && typeof (data as { message?: unknown }).message === "string") {
      return (data as { message: string }).message;
    }
  }
  return undefined;
}

/**
 * Whether the error is a definitive answer from the server (or our own pre-check)
 * that retrying through the legacy upload path would not fix.
 */
export function isNonRetryableUploadError(err: unknown): boolean {
  if (err instanceof UploadTooLargeError) return true;
  return err instanceof UploadRequestError && err.status >= 400 && err.status < 500;
}
