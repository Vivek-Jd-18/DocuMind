import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { generateEmbeddings } from '../src/services/embeddingService.js';

// Mock Supabase and Google Gemini so API & security tests run deterministically without external credentials
const mockGetUser = vi.fn();
const mockRpc = vi.fn();
const mockFrom = vi.fn();
const mockEmbedContent = vi.fn();
const mockGenerateContent = vi.fn();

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

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn().mockImplementation(() => ({
    models: {
      embedContent: mockEmbedContent,
      generateContent: mockGenerateContent,
    },
  })),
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
    AI_PROVIDER: 'gemini',
    GEMINI_API_KEY: 'test-gemini-key',
    GEMINI_CHAT_MODEL: 'gemini-3.5-flash-lite',
    GEMINI_EMBEDDING_MODEL: 'gemini-embedding-001',
    GEMINI_EMBEDDING_DIMENSIONS: 1536,
  }),
}));

const make1536Vector = (fill = 0.1) => Array.from({ length: 1536 }, () => fill);

describe('Gemini Embedding Service (Mocked)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('generates 1536-dimensional embeddings using gemini-embedding-001', async () => {
    mockEmbedContent.mockResolvedValue({
      embeddings: [{ values: make1536Vector(0.25) }],
    });

    const result = await generateEmbeddings(['Hello world']);
    expect(result).toHaveLength(1);
    expect(result[0]).toHaveLength(1536);
    expect(mockEmbedContent).toHaveBeenCalledWith({
      model: 'gemini-embedding-001',
      contents: ['Hello world'],
      config: { outputDimensionality: 1536 },
    });
  });

  it('rejects embeddings with unexpected dimensions', async () => {
    mockEmbedContent.mockResolvedValue({
      embeddings: [{ values: [0.1, 0.2, 0.3] }],
    });

    await expect(generateEmbeddings(['Hello'])).rejects.toThrow(
      'Invalid embedding dimensions: expected 1536, received 3'
    );
  });

  it('maps Gemini quota errors to a clear 429 error', async () => {
    mockEmbedContent.mockRejectedValue(new Error('RESOURCE_EXHAUSTED: quota exceeded'));

    await expect(generateEmbeddings(['Hello'])).rejects.toMatchObject({
      statusCode: 429,
      code: 'GEMINI_QUOTA_EXCEEDED',
    });
  });
});

describe('Express API Security, Validation, Gemini RAG, and Re-indexing (Mocked)', () => {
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
    mockEmbedContent.mockResolvedValue({
      embeddings: [{ values: make1536Vector(0.1) }],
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

  it('returns grounded Gemini answer and citations from retrieved chunks', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-a-uuid', email: 'a@example.com' } },
      error: null,
    });
    mockEmbedContent.mockResolvedValue({
      embeddings: [{ values: make1536Vector(0.2) }],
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
    mockGenerateContent.mockResolvedValue({
      text: 'Total Q3 revenue was $4.2 million [Source: Q3_Report.pdf, Page 4].',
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

  it('returns clear error when Gemini chat generation fails', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-a-uuid', email: 'a@example.com' } },
      error: null,
    });
    mockEmbedContent.mockResolvedValue({
      embeddings: [{ values: make1536Vector(0.2) }],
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
    mockGenerateContent.mockRejectedValue(new Error('API_KEY_INVALID'));

    const res = await request(app)
      .post('/api/chat')
      .set('Authorization', 'Bearer valid-token')
      .send({ question: 'What was Q3 revenue?' });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('GEMINI_INVALID_KEY');
  });

  it('rejects re-indexing when document is not owned by user', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-b-uuid', email: 'b@example.com' } },
      error: null,
    });
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          eq: () => ({
            single: vi.fn().mockResolvedValue({ data: null, error: new Error('Not found') }),
          }),
        }),
      }),
    });

    const res = await request(app)
      .post('/api/documents/11111111-1111-4111-8111-111111111111/reindex')
      .set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(404);
  });
});
