'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabaseClient } from '@/lib/supabase';
import {
  fetchDocuments,
  uploadDocument,
  replaceDocument,
  deleteDocument,
  askQuestion,
} from '@/lib/api';
import { DocumentItem } from '@/types';
import { DocumentList } from '@/components/DocumentList';
import { ChatPanel } from '@/components/ChatPanel';
import { FileText, LogOut, Loader2 } from 'lucide-react';

export default function AppWorkspacePage() {
  const router = useRouter();
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [docsError, setDocsError] = useState<string | null>(null);

  const loadDocuments = useCallback(async () => {
    setDocsLoading(true);
    setDocsError(null);
    try {
      const docs = await fetchDocuments();
      setDocuments(docs);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load documents';
      setDocsError(message);
    } finally {
      setDocsLoading(false);
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      try {
        const supabase = getSupabaseClient();
        const { data } = await supabase.auth.getSession();
        if (!data.session) {
          router.replace('/login');
          return;
        }
        setUserEmail(data.session.user.email ?? null);
        setAuthChecking(false);
        await loadDocuments();
      } catch {
        router.replace('/login');
      }
    };
    init();
  }, [router, loadDocuments]);

  const handleLogout = async () => {
    const supabase = getSupabaseClient();
    await supabase.auth.signOut();
    router.replace('/login');
  };

  const handleUpload = async (file: File) => {
    const newDoc = await uploadDocument(file);
    setDocuments((prev) => [newDoc, ...prev]);
  };

  const handleReplace = async (documentId: string, file: File) => {
    const updatedDoc = await replaceDocument(documentId, file);
    setDocuments((prev) => prev.map((d) => (d.id === documentId ? updatedDoc : d)));
  };

  const handleDelete = async (documentId: string) => {
    await deleteDocument(documentId);
    setDocuments((prev) => prev.filter((d) => d.id !== documentId));
  };

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <FileText className="h-4 w-4" />
            </div>
            <span className="text-base font-semibold text-slate-900">ViralLens</span>
          </div>

          <div className="flex items-center gap-3">
            {userEmail && (
              <span className="hidden text-xs text-slate-500 sm:inline">{userEmail}</span>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-4 p-4 sm:p-6 lg:grid-cols-12">
        {docsError && (
          <div className="lg:col-span-12 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {docsError}
          </div>
        )}
        <section className="lg:col-span-4 lg:h-[calc(100vh-7rem)]">
          <DocumentList
            documents={documents}
            loading={docsLoading}
            onUpload={handleUpload}
            onReplace={handleReplace}
            onDelete={handleDelete}
          />
        </section>

        <section className="min-h-[500px] lg:col-span-8 lg:h-[calc(100vh-7rem)]">
          <ChatPanel
            hasDocuments={documents.some((d) => d.status === 'completed')}
            onAsk={askQuestion}
          />
        </section>
      </main>
    </div>
  );
}
