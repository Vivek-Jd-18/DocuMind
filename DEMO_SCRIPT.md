# Demo Recording Script & Checklist

## Pre-Recording Checklist
- [ ] `.env` configured with valid Supabase URL, keys, and OpenAI API key.
- [ ] Supabase migrations `001_initial_schema.sql` and `002_storage_policies.sql` applied.
- [ ] Backend and frontend running via `npm run dev`.
- [ ] Two sample PDFs ready (e.g., `Q3_Report_v1.pdf` and `Q3_Report_v2.pdf` with an updated figure).

## Recording Script (3–4 Minutes)

1. **Signup & Login (0:00 – 0:30)**
   - Navigate to `http://localhost:3000/signup`, create an account, and log in.
   - Show the clean authenticated workspace (`/app`).

2. **PDF Upload & Processing (0:30 – 1:00)**
   - Click **Upload PDF**, select `Q3_Report_v1.pdf`.
   - Show the `Processing` state transitioning to `Ready` with page count and `v1` badge.

3. **Grounded Q&A & Citations (1:00 – 1:45)**
   - Ask a factual question answered by `Q3_Report_v1.pdf`.
   - Highlight the grounded answer and the **Sources** panel showing exact filename, page number, and supporting excerpt.

4. **Insufficient Evidence Handling (1:45 – 2:10)**
   - Ask a question not covered in the PDF (e.g., *"What is the CEO's favorite color?"*).
   - Show the *"Insufficient evidence in uploaded documents"* response with zero fabricated citations.

5. **Document Replacement (2:10 – 2:50)**
   - Click the **Replace** icon on `Q3_Report_v1.pdf` and upload `Q3_Report_v2.pdf`.
   - Ask the same factual question again and show that the answer reflects `v2` only (old `v1` chunks are never retrieved).

6. **Document Deletion (2:50 – 3:15)**
   - Click the **Delete** icon on the document.
   - Ask the question again and confirm it returns insufficient evidence because all chunks, embeddings, and storage files were deleted.

7. **Technical Decision Defense (3:15 – 3:45)**
   - Explain the **safe atomic version-replacement strategy**: new versions are processed in `is_active = false` state, and only after extraction, chunking, and embedding succeed do we swap `current_version_id` and delete old chunks/files—preventing partial or failed uploads from corrupting active RAG results.
