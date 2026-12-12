'use client';

import React, { useState, useRef, useEffect } from 'react';
import { ChatMessage } from '@/types';
import { Send, Loader2, BookOpen, AlertCircle, MessageSquare } from 'lucide-react';

interface ChatPanelProps {
  hasDocuments: boolean;
  onAsk: (question: string) => Promise<{
    answer: string;
    citations: ChatMessage['citations'];
    insufficientEvidence: boolean;
  }>;
}

export function ChatPanel({ hasDocuments, onAsk }: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const response = await onAsk(trimmed);
      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: response.answer,
        citations: response.citations,
        insufficientEvidence: response.insufficientEvidence,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const errorMsg: ChatMessage = {
        id: `error-${Date.now()}`,
        role: 'assistant',
        content: err instanceof Error ? err.message : 'Failed to get a response.',
        error: true,
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 px-5 py-3.5">
        <h2 className="text-sm font-semibold text-slate-900">Document Q&amp;A</h2>
        <p className="text-xs text-slate-500">
          Answers are grounded strictly in your active uploaded PDFs
        </p>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {messages.length === 0 ? (
          <div className="flex h-full min-h-[240px] flex-col items-center justify-center text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <MessageSquare className="h-6 w-6" />
            </div>
            <p className="text-sm font-medium text-slate-800">
              {hasDocuments
                ? 'Ask a question about your documents'
                : 'Upload a PDF to get started'}
            </p>
            <p className="mt-1 max-w-sm text-xs text-slate-500">
              Every factual answer includes exact document names, page numbers, and supporting
              excerpts.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                  msg.role === 'user'
                    ? 'bg-indigo-600 text-white'
                    : msg.error
                      ? 'border border-red-200 bg-red-50 text-red-700'
                      : 'border border-slate-200 bg-slate-50 text-slate-800'
                }`}
              >
                {msg.error && (
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-red-700">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Error
                  </div>
                )}

                <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>

                {msg.insufficientEvidence && (
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-amber-100/80 px-2 py-1 text-xs font-medium text-amber-800">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Insufficient evidence in uploaded documents
                  </div>
                )}

                {msg.citations && msg.citations.length > 0 && (
                  <div className="mt-3 border-t border-slate-200/80 pt-2.5">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                      <BookOpen className="h-3.5 w-3.5" />
                      Sources ({msg.citations.length})
                    </div>
                    <div className="space-y-2">
                      {msg.citations.map((cit, idx) => (
                        <div
                          key={`${cit.documentId}-${cit.pageNumber}-${idx}`}
                          className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2 font-medium text-slate-800">
                            <span className="truncate">{cit.fileName}</span>
                            <span className="shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                              Page {cit.pageNumber}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-3 text-slate-600">&ldquo;{cit.excerpt}&rdquo;</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))
        )}

        {sending && (
          <div className="flex justify-start">
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              <span>Searching documents and generating answer...</span>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={handleSubmit} className="border-t border-slate-200 p-3">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              hasDocuments
                ? 'Ask a question about your uploaded PDFs...'
                : 'Upload a PDF first, then ask a question...'
            }
            disabled={sending}
            maxLength={2000}
            className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-50"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span className="hidden sm:inline">Send</span>
          </button>
        </div>
      </form>
    </div>
  );
}
