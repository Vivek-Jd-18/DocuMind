import { ChatResponse, DocumentItem } from '@/types';
import { getSupabaseClient } from './supabase';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

async function getAccessToken(): Promise<string> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) {
    throw new Error('You must be logged in to perform this action.');
  }
  return data.session.access_token;
}

async function handleResponse<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `Request failed with status ${res.status}`);
  }
  return body as T;
}

export async function fetchDocuments(): Promise<DocumentItem[]> {
  const token = await getAccessToken();
  const res = await fetch(`${API_URL}/api/documents`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await handleResponse<{ documents: DocumentItem[] }>(res);
  return data.documents;
}

export async function uploadDocument(file: File): Promise<DocumentItem> {
  const token = await getAccessToken();
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${API_URL}/api/documents/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  const data = await handleResponse<{ document: DocumentItem }>(res);
  return data.document;
}

export async function replaceDocument(documentId: string, file: File): Promise<DocumentItem> {
  const token = await getAccessToken();
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${API_URL}/api/documents/${documentId}/replace`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  const data = await handleResponse<{ document: DocumentItem }>(res);
  return data.document;
}

export async function deleteDocument(documentId: string): Promise<void> {
  const token = await getAccessToken();
  const res = await fetch(`${API_URL}/api/documents/${documentId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await handleResponse<{ message: string }>(res);
}

export async function askQuestion(question: string): Promise<ChatResponse> {
  const token = await getAccessToken();
  const res = await fetch(`${API_URL}/api/chat`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ question }),
  });
  return handleResponse<ChatResponse>(res);
}
