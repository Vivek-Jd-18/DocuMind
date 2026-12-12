export type DocumentStatus = 'processing' | 'completed' | 'failed';

export interface DocumentVersion {
  id: string;
  document_id: string;
  version_number: number;
  file_name: string;
  file_size: number;
  page_count: number | null;
  status: DocumentStatus;
  error_message: string | null;
  is_active: boolean;
  created_at: string;
}

export interface DocumentItem {
  id: string;
  title: string;
  current_version_id: string | null;
  status: DocumentStatus;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  current_version?: DocumentVersion | null;
}

export interface Citation {
  documentId: string;
  documentTitle: string;
  fileName: string;
  pageNumber: number;
  excerpt: string;
  similarity: number;
}

export interface ChatResponse {
  answer: string;
  citations: Citation[];
  insufficientEvidence: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[];
  insufficientEvidence?: boolean;
  error?: boolean;
}
