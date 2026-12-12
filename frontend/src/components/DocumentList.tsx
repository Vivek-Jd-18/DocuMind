'use client';

import React, { useRef, useState } from 'react';
import { DocumentItem } from '@/types';
import {
  Upload,
  FileText,
  RefreshCw,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Clock,
} from 'lucide-react';

interface DocumentListProps {
  documents: DocumentItem[];
  loading: boolean;
  onUpload: (file: File) => Promise<void>;
  onReplace: (documentId: string, file: File) => Promise<void>;
  onDelete: (documentId: string) => Promise<void>;
}

export function DocumentList({
  documents,
  loading,
  onUpload,
  onReplace,
  onDelete,
}: DocumentListProps) {
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleUploadChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setActionError('Only PDF files are supported.');
      return;
    }

    setActionError(null);
    setUploading(true);
    try {
      await onUpload(file);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const triggerReplace = (documentId: string) => {
    setReplacingId(documentId);
    replaceInputRef.current?.click();
  };

  const handleReplaceChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetId = replacingId;
    setReplacingId(null);
    if (!file || !targetId) return;

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setActionError('Only PDF files are supported for replacement.');
      return;
    }

    setActionError(null);
    setBusyId(targetId);
    try {
      await onReplace(targetId, file);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Replacement failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (documentId: string) => {
    setActionError(null);
    setBusyId(documentId);
    try {
      await onDelete(documentId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Deletion failed');
    } finally {
      setBusyId(null);
    }
  };

  const renderStatusBadge = (doc: DocumentItem) => {
    if (doc.status === 'completed') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-3 w-3" />
          Ready
        </span>
      );
    }
    if (doc.status === 'processing') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
          <Clock className="h-3 w-3" />
          Processing
        </span>
      );
    }
    return (
      <span
        title={doc.error_message || 'Processing failed'}
        className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700"
      >
        <AlertTriangle className="h-3 w-3" />
        Failed
      </span>
    );
  };

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Your Documents</h2>
          <p className="text-xs text-slate-500">Private PDFs indexed for Q&amp;A</p>
        </div>

        <input
          ref={uploadInputRef}
          type="file"
          accept=".pdf,application/pdf"
          onChange={handleUploadChange}
          className="hidden"
        />
        <input
          ref={replaceInputRef}
          type="file"
          accept=".pdf,application/pdf"
          onChange={handleReplaceChange}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => uploadInputRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {uploading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="h-3.5 w-3.5" />
          )}
          {uploading ? 'Processing...' : 'Upload PDF'}
        </button>
      </div>

      {actionError && (
        <div className="mx-4 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {actionError}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3">
        {loading ? (
          <div className="flex h-40 items-center justify-center text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : documents.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 p-6 text-center">
            <FileText className="mb-2 h-8 w-8 text-slate-300" />
            <p className="text-sm font-medium text-slate-700">No documents yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Upload a PDF to start asking questions.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {documents.map((doc) => {
              const isBusy = busyId === doc.id;
              return (
                <li
                  key={doc.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 transition hover:border-slate-300"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900" title={doc.title}>
                        {doc.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {renderStatusBadge(doc)}
                        {doc.current_version?.version_number && (
                          <span>v{doc.current_version.version_number}</span>
                        )}
                        {doc.current_version?.page_count && (
                          <span>{doc.current_version.page_count} pages</span>
                        )}
                        <span>{new Date(doc.created_at).toLocaleDateString()}</span>
                      </div>
                      {doc.status === 'failed' && doc.error_message && (
                        <p className="mt-1.5 text-xs text-red-600">{doc.error_message}</p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => triggerReplace(doc.id)}
                        disabled={isBusy}
                        title="Replace with newer version"
                        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800 disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <RefreshCw className="h-4 w-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(doc.id)}
                        disabled={isBusy}
                        title="Delete document"
                        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-red-100 hover:text-red-600 disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
