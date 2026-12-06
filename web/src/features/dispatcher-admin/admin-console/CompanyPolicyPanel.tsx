import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Columns2, Eye, FileText, Pencil, RefreshCw, RotateCcw, Save } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { DialogFooter } from '@/shared/components/ui/dialog';
import { Label } from '@/shared/components/ui/label';
import { MarkdownContent } from '@/shared/components/MarkdownContent';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs';
import { Textarea } from '@/shared/components/ui/textarea';
import { ApiError } from '../api';
import {
  getCompanyPolicy,
  updateCompanyPolicy,
  type CompanyPolicyDocument,
} from './policyApi';
import { AdminDialog, Banner, Busy } from './ui';

const MAX_POLICY_CHARS = 200_000;

interface CompanyPolicyPanelProps {
  token: string | null;
  onNotice: (message: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function shortEtag(etag: string): string {
  return etag.replace(/"/g, '').slice(0, 8);
}

function formatUpdatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const CompanyPolicyPanel: React.FC<CompanyPolicyPanelProps> = ({ token, onNotice }) => {
  const [doc, setDoc] = useState<CompanyPolicyDocument | null>(null);
  const [draft, setDraft] = useState('');
  const [viewMode, setViewMode] = useState<'edit' | 'split' | 'preview'>('split');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [saveError, setSaveError] = useState<ApiError | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const isDirty = doc !== null && draft !== doc.content;
  const isEmpty = !draft.trim();
  const isOversized = draft.length > MAX_POLICY_CHARS;

  const liveLineCount = useMemo(() => (draft ? draft.split('\n').length : 0), [draft]);
  const liveSectionCount = useMemo(() => (draft.match(/^##\s+/gm) ?? []).length, [draft]);
  const liveBytes = useMemo(() => new TextEncoder().encode(draft).length, [draft]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setSaveError(null);
    try {
      const loaded = await getCompanyPolicy(token);
      setDoc(loaded);
      setDraft(loaded.content);
    } catch (err) {
      setLoadError(
        err instanceof ApiError
          ? err
          : new ApiError(0, 'UNKNOWN', "Couldn't load the company policy document."),
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = useCallback(async () => {
    if (!doc || saving || !isDirty || isEmpty || isOversized) return;
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await updateCompanyPolicy(token, draft, doc.etag);
      setDoc(updated);
      setDraft(updated.content);
      onNotice('Company policy saved and synced with the AI Assistant.');
    } catch (err) {
      setSaveError(
        err instanceof ApiError
          ? err
          : new ApiError(0, 'UNKNOWN', "Couldn't save the company policy document."),
      );
    } finally {
      setSaving(false);
    }
  }, [doc, draft, isDirty, isEmpty, isOversized, onNotice, saving, token]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        if (isDirty && !saving && !isEmpty && !isOversized) {
          event.preventDefault();
          void handleSave();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSave, isDirty, isEmpty, isOversized, saving]);

  function handleDiscardConfirmed() {
    setConfirmDiscard(false);
    setSaveError(null);
    if (doc) setDraft(doc.content);
  }

  return (
    <Card role="region" aria-labelledby="policy-editor-title">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="grid gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle id="policy-editor-title">Company policies</CardTitle>
            {isDirty && (
              <Badge variant="warning" data-testid="policy-dirty-badge">
                Unsaved changes
              </Badge>
            )}
          </div>
          <CardDescription>
            Authoritative Markdown knowledge base used by SwiftDrop Assistant (<code className="font-mono text-xs">company_policies.md</code>)
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => void load()}
            disabled={loading || saving}
            aria-label="Reload policy document"
            title="Reload policy document"
          >
            <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </Button>

          {isDirty && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={() => setConfirmDiscard(true)}
              data-testid="policy-discard-btn"
            >
              <RotateCcw className="mr-1.5 size-3.5" aria-hidden="true" />
              <span>Discard</span>
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            disabled={loading || saving || !isDirty || isEmpty || isOversized}
            onClick={() => void handleSave()}
            data-testid="policy-save-btn"
          >
            {saving ? (
              <Busy label="Saving…" />
            ) : (
              <>
                <Save className="mr-1.5 size-3.5" aria-hidden="true" />
                <span>Save policy</span>
              </>
            )}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {loadError && (
          <Banner
            tone="err"
            testId="policy-load-error"
            action={
              <div>
                <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                  Retry
                </Button>
              </div>
            }
          >
            {loadError.message}
          </Banner>
        )}

        {saveError && (
          <Banner
            tone={saveError.status === 412 ? 'attn' : 'err'}
            testId="policy-save-error"
            action={
              saveError.status === 412 ? (
                <div>
                  <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                    Reload latest version
                  </Button>
                </div>
              ) : undefined
            }
          >
            {saveError.message}
          </Banner>
        )}

        {isEmpty && doc && (
          <Banner tone="attn">Policy content cannot be empty.</Banner>
        )}

        {isOversized && (
          <Banner tone="err">
            Policy exceeds the {MAX_POLICY_CHARS.toLocaleString()} character limit.
          </Banner>
        )}

        {loading && !doc ? (
          <div className="space-y-3">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-96 w-full" />
          </div>
        ) : doc ? (
          <>
            {/* Metadata & View Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border bg-surface-subtle px-3 py-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
                <span className="flex items-center gap-1.5 font-medium text-foreground">
                  <FileText className="size-3.5 text-primary" aria-hidden="true" />
                  <span className="font-mono tabular-nums">v:{shortEtag(doc.etag)}</span>
                </span>
                <span className="tabular-nums">{liveSectionCount} sections</span>
                <span className="tabular-nums">{liveLineCount} lines</span>
                <span className="tabular-nums">{formatBytes(liveBytes)}</span>
                <span>Updated {formatUpdatedAt(doc.updated_at)}</span>
              </div>

              <Tabs
                value={viewMode}
                onValueChange={v => setViewMode(v as 'edit' | 'split' | 'preview')}
              >
                <TabsList className="h-8">
                  <TabsTrigger value="edit" className="gap-1.5 px-2.5 text-xs">
                    <Pencil className="size-3" aria-hidden="true" />
                    <span>Edit</span>
                  </TabsTrigger>
                  <TabsTrigger value="split" className="hidden gap-1.5 px-2.5 text-xs lg:inline-flex">
                    <Columns2 className="size-3" aria-hidden="true" />
                    <span>Split</span>
                  </TabsTrigger>
                  <TabsTrigger value="preview" className="gap-1.5 px-2.5 text-xs">
                    <Eye className="size-3" aria-hidden="true" />
                    <span>Preview</span>
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="edit" className="hidden" />
                <TabsContent value="split" className="hidden" />
                <TabsContent value="preview" className="hidden" />
              </Tabs>
            </div>

            {/* Editor / Split / Preview Workspace */}
            <div
              className={
                viewMode === 'split'
                  ? 'grid grid-cols-1 gap-4 lg:grid-cols-2'
                  : 'grid grid-cols-1 gap-4'
              }
            >
              {(viewMode === 'edit' || viewMode === 'split') && (
                <div className="flex min-w-0 flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="company-policy-markdown" className="text-xs font-medium text-text-muted">
                      Markdown source
                    </Label>
                    <span className="font-mono text-xs tabular-nums text-text-muted">
                      {draft.length.toLocaleString()} / {MAX_POLICY_CHARS.toLocaleString()}
                    </span>
                  </div>
                  <Textarea
                    id="company-policy-markdown"
                    data-testid="policy-markdown-editor"
                    value={draft}
                    onChange={event => {
                      setDraft(event.target.value);
                      if (saveError) setSaveError(null);
                    }}
                    disabled={saving}
                    spellCheck={false}
                    className="min-h-[34rem] resize-y rounded-sm border-border font-mono text-xs leading-relaxed"
                  />
                </div>
              )}

              {(viewMode === 'preview' || viewMode === 'split') && (
                <div className="flex min-w-0 flex-col gap-1.5">
                  <span className="text-xs font-medium text-text-muted">Rendered preview</span>
                  <div
                    data-testid="policy-markdown-preview"
                    className="min-h-[34rem] max-h-[42rem] overflow-y-auto rounded-sm border border-border bg-canvas p-4"
                  >
                    <MarkdownContent content={draft} emptyLabel="Nothing to preview yet." />
                  </div>
                </div>
              )}
            </div>
          </>
        ) : null}
      </CardContent>

      {confirmDiscard && (
        <AdminDialog
          title="Discard unsaved changes?"
          description="Your local edits to company_policies.md will be reverted to the last saved version."
          onClose={() => setConfirmDiscard(false)}
        >
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmDiscard(false)}>
              Keep editing
            </Button>
            <Button type="button" variant="destructive" onClick={handleDiscardConfirmed}>
              Discard changes
            </Button>
          </DialogFooter>
        </AdminDialog>
      )}
    </Card>
  );
};
