import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

// Mock Supabase and OpenAI so API & security tests run deterministically without external credentials
const mockGetUser = vi.fn();
const mockRpc = vi.fn();
const mockFrom = vi.fn();
const mockEmbeddingsCreate = vi.fn();
const mockChatCreate = vi.fn();

vi.mock('../src/config/supabase.js', () => ({
  getSupabaseAdmin: () => ({
    auth: { getUser: mockGetUser },
    rpc: mockRpc,
    from: mockFrom,
    storage: {
      from: () => ({
        upload: vi.fn().mockResolvedValue({ error: null }),
        remove: vi.fn().mockResolvedValue({ error: null }),
      }),
    },
  }),
}));

vi.mock('../src/config/openai.js', () => ({
  getOpenAI: () => ({
    embeddings: { create: mockEmbeddingsCreate },
    chat: { completions: { create: mockChatCreate } },
  }),
}));

vi.mock('../src/config/env.js', () => ({
  getEnv: () => ({
    NODE_ENV: 'test',
    PORT: 4000,
    FRONTEND_URL: 'http://localhost:3000',
    MAX_FILE_SIZE_MB: 20,
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_ROLE_KEY: 'service',
    SUPABASE_STORAGE_BUCKET: 'documents',
    OPENAI_API_KEY: 'sk-test',
    OPENAI_EMBEDDING_MODEL: 'text-embedding-3-small',
    OPENAI_CHAT_MODEL: 'gpt-4o-mini',
  }),
}));

describe('Express API Security, Validation, and RAG', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res1 = await request(app).get('/api/documents');
    expect(res1.status).toBe(401);

    const res2 = await request(app).post('/api/chat').send({ question: 'Hello?' });
    expect(res2.status).toBe(401);
  });

  it('rejects invalid Bearer token with 401', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: new Error('Invalid token') });

    const res = await request(app)
      .get('/api/documents')
      .set('Authorization', 'Bearer invalid-token');

    expect(res.status).toBe(401);
  });

  it('rejects non-PDF file uploads with 400', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-a', email: 'a@example.com' } },
      error: null,
    });

    const res = await request(app)
      .post('/api/documents/upload')
      .set('Authorization', 'Bearer valid-token')
      .attach('file', Buffer.from('not a pdf'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_FILE_TYPE');
  });

  it('rejects invalid UUID on document routes with 400', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-a', email: 'a@example.com' } },
      error: null,
    });

    const res = await request(app)
      .delete('/api/documents/not-a-uuid')
      .set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('rejects empty chat question with 400', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-a', email: 'a@example.com' } },
      error: null,
    });

    const res = await request(app)
      .post('/api/chat')
      .set('Authorization', 'Bearer valid-token')
      .send({ question: '   ' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('scopes vector search to authenticated user and handles insufficient evidence', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-a-uuid', email: 'a@example.com' } },
      error: null,
    });
    mockEmbeddingsCreate.mockResolvedValue({
      data: [{ index: 0, embedding: [0.1, 0.2, 0.3] }],
    });
    mockRpc.mockResolvedValue({ data: [], error: null });

    const res = await request(app)
      .post('/api/chat')
      .set('Authorization', 'Bearer valid-token')
      .send({ question: 'What is the secret revenue?' });

    expect(res.status).toBe(200);
    expect(res.body.insufficientEvidence).toBe(true);
    expect(res.body.citations).toEqual([]);
    expect(mockRpc).toHaveBeenCalledWith(
      'match_document_chunks',
      expect.objectContaining({
        p_owner_id: 'user-a-uuid',
      })
    );
  });

  it('returns grounded answer and citations from retrieved chunks', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-a-uuid', email: 'a@example.com' } },
      error: null,
    });
    mockEmbeddingsCreate.mockResolvedValue({
      data: [{ index: 0, embedding: [0.1, 0.2, 0.3] }],
    });
    mockRpc.mockResolvedValue({
      data: [
        {
          chunk_id: 'chunk-1',
          document_id: 'doc-1',
          version_id: 'ver-1',
          document_title: 'Q3_Report.pdf',
          file_name: 'Q3_Report.pdf',
          page_number: 4,
          chunk_index: 0,
          content: 'Total Q3 revenue was $4.2 million.',
          similarity: 0.89,
        },
      ],
      error: null,
    });
    mockChatCreate.mockResolvedValue({
      choices: [
        {
          message: {
            content: 'Total Q3 revenue was $4.2 million [Source: Q3_Report.pdf, Page 4].',
          },
        },
      ],
    });

    const res = await request(app)
      .post('/api/chat')
      .set('Authorization', 'Bearer valid-token')
      .send({ question: 'What was Q3 revenue?' });

    expect(res.status).toBe(200);
    expect(res.body.insufficientEvidence).toBe(false);
    expect(res.body.answer).toContain('$4.2 million');
    expect(res.body.citations).toHaveLength(1);
    expect(res.body.citations[0]).toMatchObject({
      documentId: 'doc-1',
      fileName: 'Q3_Report.pdf',
      pageNumber: 4,
    });
  });
});
