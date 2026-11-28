"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  KeyRound,
  Loader2,
  LogIn,
  Plus,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/store/auth-context";
import {
  API_KEY_SCOPES,
  ApiKeyDTO,
  ApiKeyScope,
  CreatedApiKeyDTO,
  DEFAULT_EXPIRY_DAYS,
  EXPIRY_OPTIONS_DAYS,
  MAX_ACTIVE_API_KEYS,
  MCP_SERVER_URL,
  buildMcpConfig,
  countActiveKeys,
  createApiKey,
  expiresSoon,
  isExpired,
  listApiKeys,
  revokeApiKey,
} from "@/utility/apiKeys";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const CAPABILITIES: { label: string; write?: boolean }[] = [
  { label: "Search and browse videos, channels, categories and trending" },
  { label: "Read video details, comments and your own playlists and analytics" },
  { label: "Post and delete comments", write: true },
  { label: "Like videos and subscribe to channels", write: true },
  { label: "Create and edit playlists, and edit your videos' details", write: true },
  { label: "Upload videos (private by default)", write: true },
];

function formatDate(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copied`);
  } catch {
    toast.error("Couldn't copy to clipboard");
  }
}

function CopyField({ value, label, multiline }: { value: string; label: string; multiline?: boolean }) {
  return (
    <div className="relative group">
      {multiline ? (
        <pre className="text-xs bg-muted/60 border border-border/50 rounded-lg p-3 pr-12 overflow-x-auto whitespace-pre">
          {value}
        </pre>
      ) : (
        <code className="block text-sm bg-muted/60 border border-border/50 rounded-lg px-3 py-2 pr-12 break-all">
          {value}
        </code>
      )}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={`Copy ${label}`}
        className="absolute top-1.5 right-1.5 h-7 w-7 p-0"
        onClick={() => copyText(value, label)}
      >
        <Copy className="w-3.5 h-3.5" />
      </Button>
    </div>
  );
}

export default function IntegrationsSettings() {
  const { token, isAuthenticated, isLoaded } = useAuth();

  const [keys, setKeys] = useState<ApiKeyDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Create dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ApiKeyScope[]>(["READ"]);
  const [expiresInDays, setExpiresInDays] = useState<number>(DEFAULT_EXPIRY_DAYS);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Show-once dialog
  const [createdKey, setCreatedKey] = useState<CreatedApiKeyDTO | null>(null);
  const [savedAck, setSavedAck] = useState(false);
  // Most recent key, used to pre-fill the config snippet for this page visit only.
  const [snippetKey, setSnippetKey] = useState<string | undefined>(undefined);

  // Revoke dialog
  const [revokeTarget, setRevokeTarget] = useState<ApiKeyDTO | null>(null);
  const [revoking, setRevoking] = useState(false);

  const loadKeys = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setLoadError(null);
    try {
      setKeys(await listApiKeys(token));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load API keys");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!isLoaded) return;
    if (!token) {
      setLoading(false);
      return;
    }
    loadKeys();
  }, [isLoaded, token, loadKeys]);

  const activeCount = countActiveKeys(keys);
  const atLimit = activeCount >= MAX_ACTIVE_API_KEYS;

  const resetCreateForm = () => {
    setName("");
    setScopes(["READ"]);
    setExpiresInDays(DEFAULT_EXPIRY_DAYS);
    setCreateError(null);
  };

  const toggleScope = (scope: ApiKeyScope) => {
    if (scope === "READ") return;
    setScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !name.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      const created = await createApiKey({ name, scopes, expiresInDays }, token);
      // Keep the secret out of the list state; it lives only in the show-once dialog.
      const listed: ApiKeyDTO = { ...created };
      delete (listed as Partial<CreatedApiKeyDTO>).key;
      setKeys((prev) => [listed, ...prev]);
      setCreatedKey(created);
      setSnippetKey(created.key);
      setSavedAck(false);
      setCreateOpen(false);
      resetCreateForm();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create API key");
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async () => {
    if (!token || !revokeTarget) return;
    setRevoking(true);
    try {
      await revokeApiKey(revokeTarget.id, token);
      setKeys((prev) => prev.filter((k) => k.id !== revokeTarget.id));
      toast.success(`Revoked "${revokeTarget.name}"`);
      setRevokeTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to revoke API key");
    } finally {
      setRevoking(false);
    }
  };

  if (isLoaded && !isAuthenticated) {
    return (
      <div className="w-full flex justify-center py-12 px-4">
        <Card className="max-w-md w-full text-center p-8 space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
            <Bot className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold tracking-tight">Integrations</h2>
            <p className="text-sm text-muted-foreground">Sign in to connect BuzzClips to AI assistants.</p>
          </div>
          <Link href="/auth/login?next=/settings/integrations" className="block pt-2">
            <Button className="w-full">
              <LogIn className="w-4 h-4 mr-2" />
              Sign in
            </Button>
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="w-full flex justify-center py-6 sm:py-10 px-4">
      <div className="w-full max-w-4xl space-y-6">
        <div className="flex items-center gap-3 pb-4 border-b border-border/40">
          <div className="p-3 rounded-2xl bg-primary/10 text-primary border border-primary/20">
            <Bot className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Settings</p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Integrations</h1>
          </div>
        </div>

        {/* Connect to AI assistants */}
        <Card>
          <CardHeader>
            <CardTitle>Connect to AI assistants</CardTitle>
            <CardDescription>
              Use BuzzClips from Claude and other AI assistants that support the Model Context Protocol (MCP).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Server URL</p>
              <CopyField value={MCP_SERVER_URL} label="Server URL" />
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Client config</p>
              <CopyField value={buildMcpConfig(snippetKey)} label="Config" multiline />
              <p className="text-xs text-muted-foreground">
                {snippetKey
                  ? "Your new key is filled in. Keep this config private: anyone with it can act as you."
                  : "Create an API key below and replace <YOUR_API_KEY> with it."}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                What the assistant can do
              </p>
              <ul className="space-y-1.5 text-sm">
                {CAPABILITIES.map((c) => (
                  <li key={c.label} className="flex items-start gap-2">
                    <Check className="w-4 h-4 mt-0.5 text-primary shrink-0" />
                    <span>
                      {c.label}
                      {c.write && (
                        <Badge variant="outline" className="ml-2 text-[10px] px-1.5 py-0 text-amber-600 border-amber-500/40">
                          acts on your account
                        </Badge>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                Write actions need the Write scope, and uploads need the Upload scope.
              </p>
            </div>

            {token && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  Session token
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0">beta / developer</Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  Copies your current login token. It expires in about an hour and has full access to your
                  account, with no scopes. Use an API key instead unless you&apos;re testing.
                </p>
                <Button type="button" variant="outline" size="sm" onClick={() => copyText(token, "Session token")}>
                  <Copy className="w-3.5 h-3.5 mr-1.5" />
                  Copy my token
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* API keys */}
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
            <div className="space-y-1.5">
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="w-5 h-5" />
                API keys
              </CardTitle>
              <CardDescription>
                Personal keys for AI assistants. They only work on the MCP server, not the rest of the API.{" "}
                {activeCount}/{MAX_ACTIVE_API_KEYS} active.
              </CardDescription>
            </div>
            <Button
              size="sm"
              onClick={() => {
                resetCreateForm();
                setCreateOpen(true);
              }}
              disabled={atLimit || !token}
              title={atLimit ? `You can have at most ${MAX_ACTIVE_API_KEYS} active keys` : undefined}
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Create key
            </Button>
          </CardHeader>
          <CardContent>
            {atLimit && (
              <p className="text-sm text-amber-600 mb-3">
                You&apos;ve reached the limit of {MAX_ACTIVE_API_KEYS} active keys. Revoke one to create another.
              </p>
            )}
            {loading ? (
              <div className="space-y-2">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            ) : loadError ? (
              <div className="text-sm text-destructive flex items-center justify-between gap-3">
                <span>{loadError}</span>
                <Button variant="outline" size="sm" onClick={loadKeys}>
                  Retry
                </Button>
              </div>
            ) : keys.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">No API keys yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Key</TableHead>
                    <TableHead>Scopes</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead>Expires</TableHead>
                    <TableHead>Last used</TableHead>
                    <TableHead className="text-right">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {keys.map((k) => {
                    const expired = isExpired(k);
                    const soon = expiresSoon(k);
                    return (
                      <TableRow key={k.id} className={expired ? "opacity-60" : undefined}>
                        <TableCell className="font-medium">{k.name}</TableCell>
                        <TableCell>
                          <code className="text-xs">{k.keyPrefix}…</code>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {(k.scopes || []).map((s) => (
                              <Badge key={s} variant="secondary" className="text-[10px] px-1.5 py-0">
                                {s.charAt(0) + s.slice(1).toLowerCase()}
                              </Badge>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">{formatDate(k.createdAt)}</TableCell>
                        <TableCell className="text-xs">
                          <div className="flex items-center gap-1.5">
                            {formatDate(k.expiresAt)}
                            {expired && (
                              <Badge variant="destructive" className="text-[10px] px-1.5 py-0">Expired</Badge>
                            )}
                            {soon && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 text-amber-600 border-amber-500/40">
                                Expires soon
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">{k.lastUsedAt ? formatDate(k.lastUsedAt) : "Never"}</TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
                            onClick={() => setRevokeTarget(k)}
                            aria-label={`Revoke ${k.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5 mr-1" />
                            Revoke
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Create key dialog */}
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Create API key</DialogTitle>
              <DialogDescription>The key acts as you, within the scopes you choose.</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="api-key-name" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Name
                </label>
                <Input
                  id="api-key-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Claude Desktop"
                  maxLength={100}
                  required
                />
              </div>

              <fieldset className="space-y-2">
                <legend className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Scopes</legend>
                {API_KEY_SCOPES.map((s) => (
                  <label key={s.value} className="flex items-start gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={scopes.includes(s.value)}
                      disabled={s.locked}
                      onChange={() => toggleScope(s.value)}
                    />
                    <span>
                      <span className="font-medium">{s.label}</span>
                      {s.locked && <span className="text-muted-foreground"> (always on)</span>}
                      <span className="block text-xs text-muted-foreground">{s.description}</span>
                    </span>
                  </label>
                ))}
              </fieldset>

              <div className="space-y-1.5">
                <label htmlFor="api-key-expiry" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Expires after
                </label>
                <select
                  id="api-key-expiry"
                  value={expiresInDays}
                  onChange={(e) => setExpiresInDays(Number(e.target.value))}
                  className="w-full bg-background border border-border/50 rounded-md px-3 py-2 text-sm"
                >
                  {EXPIRY_OPTIONS_DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d} days
                    </option>
                  ))}
                </select>
              </div>

              {createError && (
                <p role="alert" className="text-sm text-destructive">
                  {createError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={creating || !name.trim()}>
                  {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : "Create key"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* Show-once dialog: no close button, can't be dismissed until acknowledged */}
        <AlertDialog open={!!createdKey}>
          <AlertDialogContent onEscapeKeyDown={(e) => e.preventDefault()}>
            <AlertDialogHeader>
              <AlertDialogTitle>Copy your new API key</AlertDialogTitle>
              <AlertDialogDescription>
                You won&apos;t see this again. Store it somewhere safe, like a password manager. Anyone with this key
                can act as you through AI assistants.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {createdKey && <CopyField value={createdKey.key} label="API key" />}
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={savedAck} onChange={(e) => setSavedAck(e.target.checked)} />
              I&apos;ve saved it
            </label>
            <AlertDialogFooter>
              <AlertDialogAction disabled={!savedAck} onClick={() => setCreatedKey(null)}>
                Done
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Revoke confirmation */}
        <AlertDialog open={!!revokeTarget} onOpenChange={(open) => !open && !revoking && setRevokeTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Revoke &ldquo;{revokeTarget?.name}&rdquo;?</AlertDialogTitle>
              <AlertDialogDescription>
                Any assistant using this key will stop working immediately. This can&apos;t be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={revoking}>Cancel</AlertDialogCancel>
              <Button variant="destructive" onClick={handleRevoke} disabled={revoking}>
                {revoking ? <Loader2 className="w-4 h-4 animate-spin" /> : "Revoke key"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
