import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import IntegrationsSettings from "@/components/settings/IntegrationsSettings";
import { useAuth } from "@/store/auth-context";
import { createApiKey, listApiKeys, revokeApiKey } from "@/utility/apiKeys";

jest.mock("@/store/auth-context", () => ({ useAuth: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/utility/apiKeys", () => {
  const actual = jest.requireActual("@/utility/apiKeys");
  return { ...actual, listApiKeys: jest.fn(), createApiKey: jest.fn(), revokeApiKey: jest.fn() };
});

const future = (days: number) => new Date(Date.now() + days * 86400000).toISOString();

const key = (id: number, overrides: Record<string, unknown> = {}) => ({
  id,
  name: `Key ${id}`,
  keyPrefix: `bzk_${id}`,
  scopes: ["READ"],
  createdAt: new Date().toISOString(),
  expiresAt: future(90),
  lastUsedAt: null,
  ...overrides,
});

describe("IntegrationsSettings", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useAuth as jest.Mock).mockReturnValue({ token: "tok", isAuthenticated: true, isLoaded: true });
  });

  it("asks signed-out users to sign in", () => {
    (useAuth as jest.Mock).mockReturnValue({ token: null, isAuthenticated: false, isLoaded: true });
    render(<IntegrationsSettings />);
    expect(screen.getByText(/sign in to connect/i)).toBeInTheDocument();
    expect(listApiKeys).not.toHaveBeenCalled();
  });

  it("shows the MCP server URL and lists keys with expiry badges", async () => {
    (listApiKeys as jest.Mock).mockResolvedValue([
      key(1),
      key(2, { expiresAt: future(3) }),
      key(3, { expiresAt: future(-1) }),
    ]);
    render(<IntegrationsSettings />);
    expect(screen.getAllByText("https://buzzclips.app/api/mcp").length).toBeGreaterThan(0);
    expect(await screen.findByText("Key 1")).toBeInTheDocument();
    expect(screen.getByText("Expires soon")).toBeInTheDocument();
    expect(screen.getByText("Expired")).toBeInTheDocument();
    expect(screen.getByText(/2\/10 active/)).toBeInTheDocument();
  });

  it("disables creating at the 10-active-key limit", async () => {
    (listApiKeys as jest.Mock).mockResolvedValue(Array.from({ length: 10 }, (_, i) => key(i + 1)));
    render(<IntegrationsSettings />);
    await screen.findByText("Key 1");
    expect(screen.getByRole("button", { name: /create key/i })).toBeDisabled();
    expect(screen.getByText(/reached the limit/i)).toBeInTheDocument();
  });

  it("shows a load error with retry", async () => {
    (listApiKeys as jest.Mock).mockRejectedValueOnce(new Error("Failed to load API keys (500)"));
    (listApiKeys as jest.Mock).mockResolvedValueOnce([]);
    render(<IntegrationsSettings />);
    expect(await screen.findByText("Failed to load API keys (500)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("No API keys yet.")).toBeInTheDocument();
  });

  it("creates a key, shows it once, and requires acknowledgement before closing", async () => {
    (listApiKeys as jest.Mock).mockResolvedValue([]);
    (createApiKey as jest.Mock).mockResolvedValue({ ...key(9, { name: "Claude" }), key: "bzk_full_secret" });
    render(<IntegrationsSettings />);
    await screen.findByText("No API keys yet.");

    fireEvent.click(screen.getByRole("button", { name: /create key/i }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Claude" } });
    fireEvent.click(screen.getByLabelText(/^Write/));
    fireEvent.submit(screen.getByLabelText("Name").closest("form")!);

    await waitFor(() =>
      expect(createApiKey).toHaveBeenCalledWith({ name: "Claude", scopes: ["READ", "WRITE"], expiresInDays: 90 }, "tok")
    );
    expect(await screen.findByText(/won.t see this again/i)).toBeInTheDocument();
    expect(screen.getAllByText(/bzk_full_secret/).length).toBeGreaterThan(0);

    const done = screen.getByRole("button", { name: "Done" });
    expect(done).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/i.ve saved it/i));
    expect(done).toBeEnabled();
    fireEvent.click(done);
    await waitFor(() => expect(screen.queryByText(/won.t see this again/i)).not.toBeInTheDocument());
    expect(screen.getByText("Claude")).toBeInTheDocument();
  });

  it("shows the backend error when creation fails", async () => {
    (listApiKeys as jest.Mock).mockResolvedValue([]);
    (createApiKey as jest.Mock).mockRejectedValue(new Error("You can have at most 10 active API keys"));
    render(<IntegrationsSettings />);
    await screen.findByText("No API keys yet.");
    fireEvent.click(screen.getByRole("button", { name: /create key/i }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "x" } });
    fireEvent.submit(screen.getByLabelText("Name").closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("at most 10 active API keys");
  });

  it("revokes a key after confirmation", async () => {
    (listApiKeys as jest.Mock).mockResolvedValue([key(1)]);
    (revokeApiKey as jest.Mock).mockResolvedValue(undefined);
    render(<IntegrationsSettings />);
    await screen.findByText("Key 1");
    fireEvent.click(screen.getByRole("button", { name: "Revoke Key 1" }));
    fireEvent.click(await screen.findByRole("button", { name: "Revoke key" }));
    await waitFor(() => expect(revokeApiKey).toHaveBeenCalledWith(1, "tok"));
    await waitFor(() => expect(screen.queryByText("Key 1")).not.toBeInTheDocument());
  });
});
