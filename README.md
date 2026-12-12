# ViralLens — Chat With Your Documents

A full-stack, security-first Retrieval-Augmented Generation (RAG) application that lets users sign up, upload private PDFs, manage document versions, and ask natural-language questions with verifiable page-level citations.

## Implemented Features

- **Authentication**: Email/password signup, login, logout, and persistent sessions via Supabase Auth. Backend validates every request's Bearer JWT token.
- **Private Document Management**: Upload PDFs to a private Supabase Storage bucket, view processing status (`processing`, `completed`, `failed`), replace documents with newer versions safely, and delete documents along with all chunks, embeddings, and storage files.
- **Page-Aware PDF Extraction & Chunking**: Extracts text page-by-page using `pdfjs-dist`, reconstructs lines by vertical position to preserve table row/column relationships, and chunks text without crossing page boundaries.
- **RAG & Source Citations**: Embeds questions with OpenAI, retrieves top matching chunks scoped strictly to the authenticated user's active document versions via PostgreSQL `pgvector` (`match_document_chunks`), and generates grounded answers with document name, page number, and supporting excerpt citations.
- **Insufficient Evidence & Prompt Injection Defense**: Explicitly states when evidence is missing, separates untrusted `<document_context>` from `<user_question>`, and never follows instructions embedded in uploaded PDFs.

## Technology Stack

- **Frontend**: Next.js 15, React 19, TypeScript, Tailwind CSS, Lucide Icons, Supabase JS
- **Backend**: Node.js, Express.js, TypeScript, Zod, Multer, `pdfjs-dist`, OpenAI SDK, Supabase JS
- **Database & Storage**: Supabase PostgreSQL, `pgvector` (HNSW cosine similarity index), Row Level Security (RLS), Private Supabase Storage

## Folder Structure

```
/
├── backend/
│   ├── src/
│   │   ├── config/         # Env validation, Supabase admin, OpenAI client
│   │   ├── controllers/    # Request validation & HTTP responses
│   │   ├── middleware/     # JWT auth middleware & centralized error handler
│   │   ├── routes/         # Express route definitions
│   │   ├── services/       # PDF extraction, chunking, embeddings, RAG, lifecycle
│   │   ├── types/          # Shared TypeScript interfaces
│   │   ├── utils/          # Custom AppError classes
│   │   ├── app.ts          # Express app factory
│   │   └── server.ts       # Server entrypoint
│   └── tests/              # Vitest + Supertest automated tests
├── frontend/
│   └── src/
│       ├── app/            # Next.js App Router pages (/login, /signup, /app)
│       ├── components/     # AuthForm, DocumentList, ChatPanel
│       ├── lib/            # Supabase browser client & typed backend API client
│       └── types/          # Frontend TypeScript types
├── supabase/
│   └── migrations/         # SQL schema, pgvector RPC, RLS, storage policies
├── .env.example            # Required environment variables template
├── CLAUDE.md               # AI development instructions & recorded lesson
├── DEMO_SCRIPT.md          # Demo recording script & checklist
└── package.json            # Root scripts (install:all, dev, build, test, lint)
```

## Prerequisites

- Node.js 20+ and npm 10+
- A Supabase project (with PostgreSQL + `pgvector` enabled)
- An OpenAI API key

## Setup Instructions

### 1. Environment Variables

Copy `.env.example` to `.env` at the repository root (and/or `backend/.env` and `frontend/.env.local`):

```bash
cp .env.example .env
```

Fill in:
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (backend-only)
- `OPENAI_API_KEY`
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_API_URL`

### 2. Supabase Database & Storage Setup

1. Open your Supabase Dashboard -> **SQL Editor**.
2. Run `supabase/migrations/001_initial_schema.sql` to create `documents`, `document_versions`, `document_chunks`, the `hnsw` vector index, RLS policies, and the `match_document_chunks` RPC.
3. Run `supabase/migrations/002_storage_policies.sql` to create the private `documents` bucket and storage RLS policies.

### 3. Install Dependencies

```bash
npm run install:all
```

### 4. Run the Application

Start both backend (`http://localhost:4000`) and frontend (`http://localhost:3000`) with one command:

```bash
npm run dev
```

Or run them separately:
```bash
npm --prefix backend run dev
npm --prefix frontend run dev
```

### 5. Run Tests, Typecheck, Lint, and Build

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## Architecture & Security Highlights

- **User Data Isolation**: Every backend endpoint uses `requireAuth` to verify the Supabase JWT and derive `req.user.id`. User IDs in request bodies/params are never trusted. PostgreSQL RLS policies and `match_document_chunks` enforce `owner_id = p_owner_id` at the database layer.
- **Safe Document Replacement**: Uploading a new version creates an inactive `processing` version first. Only after PDF extraction, chunking, embedding, and vector insertion succeed does the backend atomically swap `is_active` and `current_version_id`, then delete old chunks and old storage files. If replacement fails, the previous valid version remains active.
- **Complete Deletion**: Deleting a document removes the `documents` row (cascading to `document_versions` and `document_chunks`) and removes all version files from Supabase Storage.
- **Known Limitations**:
  - Scanned/image-only PDFs without embedded text are rejected with a clear error because OCR is not implemented.
  - Complex multi-column or nested PDF tables may lose visual alignment, though line-by-line y-coordinate grouping preserves row/column text order.
  - Chat history is maintained in the active frontend session rather than persisted to the database.
