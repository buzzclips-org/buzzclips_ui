import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import UploadPage from "@/components/video/UploadPage";
import { uploadVideo } from "@/utility/videoUpload";
import { MAX_UPLOAD_BYTES, UploadRequestError } from "@/utility/uploadErrors";

jest.mock("@/store/auth-context", () => ({
  useAuth: () => ({ user: { userId: "uid-1" }, token: "tok" }),
}));
jest.mock("@/store/language-context", () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { error: jest.fn(), success: jest.fn() }) }));
jest.mock("@/components/editor/engine/storage", () => ({
  loadPendingExport: jest.fn(() => Promise.resolve(null)),
  clearPendingExport: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/utility/videoUpload", () => ({
  ...jest.requireActual("@/utility/videoUpload"),
  uploadVideo: jest.fn(),
  subscribeTranscodeProgress: jest.fn(() => () => {}),
}));

const mockedUpload = uploadVideo as jest.Mock;

const fileInput = (container: HTMLElement) => container.querySelector('input[type="file"]') as HTMLInputElement;

const pick = (container: HTMLElement, file: File) =>
  fireEvent.change(fileInput(container), { target: { files: [file] } });

const video = (size?: number) => {
  const f = new File(["data"], "clip.mp4", { type: "video/mp4" });
  if (size !== undefined) Object.defineProperty(f, "size", { value: size });
  return f;
};

const submit = async (container: HTMLElement) => {
  pick(container, video());
  const button = await screen.findByRole("button", { name: /upload.publishButton/ });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
});

describe("UploadPage", () => {
  it("only accepts the backend's video types", () => {
    const { container } = render(<UploadPage />);
    expect(fileInput(container)).toHaveAttribute(
      "accept",
      "video/mp4,video/quicktime,video/webm,video/x-matroska,video/x-msvideo,video/mpeg"
    );
  });

  it("blocks files over 2 GB before uploading", () => {
    const { container } = render(<UploadPage />);
    pick(container, video(MAX_UPLOAD_BYTES + 1));
    expect(toast.error).toHaveBeenCalledWith("Max file size is 2 GB");
    expect(screen.getByRole("alert")).toHaveTextContent("Max file size is 2 GB");
    expect(screen.queryByText("clip.mp4")).not.toBeInTheDocument();
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("shows the server's message when complete-presigned fails", async () => {
    mockedUpload.mockRejectedValue(
      new UploadRequestError({ status: 403, message: "raw", serverMessage: "Not authorized for this upload" })
    );
    const { container } = render(<UploadPage />);
    await submit(container);
    expect(await screen.findByRole("alert")).toHaveTextContent("Not authorized for this upload");
    expect(toast.error).toHaveBeenCalledWith("Not authorized for this upload");
  });

  it("shows the Retry-After wait on a 429", async () => {
    mockedUpload.mockRejectedValue(new UploadRequestError({ status: 429, message: "raw", retryAfterSeconds: 42 }));
    const { container } = render(<UploadPage />);
    await submit(container);
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many uploads, try again in 42 seconds.");
  });

  it("falls back to the generic message for unknown errors", async () => {
    mockedUpload.mockRejectedValue(new Error("boom"));
    const { container } = render(<UploadPage />);
    await submit(container);
    expect(await screen.findByRole("alert")).toHaveTextContent("Video Upload Failed");
  });
});
