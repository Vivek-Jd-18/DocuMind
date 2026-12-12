import { Request } from 'express';

export interface AuthenticatedUser {
  id: string;
  email?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

export type DocumentStatus = 'processing' | 'completed' | 'failed';

export interface DocumentRecord {
  id: string;
  owner_id: string;
  title: string;
  current_version_id: string | null;
  status: DocumentStatus;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  current_version?: DocumentVersionRecord | null;
}

export interface DocumentVersionRecord {
  id: string;
  document_id: string;
  owner_id: string;
  version_number: number;
  file_name: string;
  file_size: number;
  storage_path: string;
  page_count: number | null;
  status: DocumentStatus;
  error_message: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export interface TextChunk {
  pageNumber: number;
  chunkIndex: number;
  content: string;
}

export interface MatchedChunk {
  chunk_id: string;
  document_id: string;
  version_id: string;
  document_title: string;
  file_name: string;
  page_number: number;
  chunk_index: number;
  content: string;
  similarity: number;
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
