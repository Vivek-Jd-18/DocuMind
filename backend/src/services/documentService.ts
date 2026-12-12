import crypto from 'crypto';
import { getSupabaseAdmin } from '../config/supabase.js';
import { getEnv } from '../config/env.js';
import { extractPdfPages } from './pdfService.js';
import { chunkPages } from './chunkingService.js';
import { generateEmbeddings } from './embeddingService.js';
import { DocumentRecord, DocumentVersionRecord } from '../types/index.js';
import { NotFoundError, AppError } from '../utils/errors.js';

export interface UploadedFileInput {
  originalname: string;
  buffer: Buffer;
  size: number;
  mimetype: string;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
}

function buildStoragePath(ownerId: string, originalName: string): string {
  const uniqueId = crypto.randomUUID();
  return `${ownerId}/${uniqueId}-${sanitizeFileName(originalName)}`;
}

async function processAndIndexVersion(
  ownerId: string,
  documentId: string,
  versionId: string,
  buffer: Buffer
): Promise<number> {
  const supabase = getSupabaseAdmin();

  const { pages, pageCount } = await extractPdfPages(buffer);
  const chunks = chunkPages(pages);

  if (chunks.length === 0) {
    throw new AppError('No text chunks could be created from this PDF', 422, 'EMPTY_CHUNKS');
  }

  const embeddings = await generateEmbeddings(chunks.map((c) => c.content));

  const chunkRows = chunks.map((chunk, idx) => ({
    document_id: documentId,
    version_id: versionId,
    owner_id: ownerId,
    page_number: chunk.pageNumber,
    chunk_index: chunk.chunkIndex,
    content: chunk.content,
    embedding: JSON.stringify(embeddings[idx]),
  }));

  // Insert chunks in batches of 100
  for (let i = 0; i < chunkRows.length; i += 100) {
    const batch = chunkRows.slice(i, i + 100);
    const { error: insertError } = await supabase.from('document_chunks').insert(batch);
    if (insertError) {
      throw new AppError(`Failed to store document chunks: ${insertError.message}`, 500);
    }
  }

  return pageCount;
}

export async function uploadDocument(
  ownerId: string,
  file: UploadedFileInput
): Promise<DocumentRecord> {
  const supabase = getSupabaseAdmin();
  const env = getEnv();
  const storagePath = buildStoragePath(ownerId, file.originalname);

  // 1. Upload original PDF to private Supabase Storage
  const { error: uploadError } = await supabase.storage
    .from(env.SUPABASE_STORAGE_BUCKET)
    .upload(storagePath, file.buffer, {
      contentType: 'application/pdf',
      upsert: false,
    });

  if (uploadError) {
    throw new AppError(`Failed to upload file to storage: ${uploadError.message}`, 500);
  }

  // 2. Create document record (status: processing)
  const { data: docData, error: docError } = await supabase
    .from('documents')
    .insert({
      owner_id: ownerId,
      title: file.originalname,
      status: 'processing',
    })
    .select()
    .single();

  if (docError || !docData) {
    await supabase.storage.from(env.SUPABASE_STORAGE_BUCKET).remove([storagePath]);
    throw new AppError(`Failed to create document record: ${docError?.message}`, 500);
  }

  // 3. Create version 1 record (is_active: false, status: processing)
  const { data: versionData, error: versionError } = await supabase
    .from('document_versions')
    .insert({
      document_id: docData.id,
      owner_id: ownerId,
      version_number: 1,
      file_name: file.originalname,
      file_size: file.size,
      storage_path: storagePath,
      status: 'processing',
      is_active: false,
    })
    .select()
    .single();

  if (versionError || !versionData) {
    await supabase.from('documents').delete().eq('id', docData.id).eq('owner_id', ownerId);
    await supabase.storage.from(env.SUPABASE_STORAGE_BUCKET).remove([storagePath]);
    throw new AppError(`Failed to create document version: ${versionError?.message}`, 500);
  }

  // 4. Process PDF, generate embeddings, and activate only on full success
  try {
    const pageCount = await processAndIndexVersion(
      ownerId,
      docData.id,
      versionData.id,
      file.buffer
    );

    await supabase
      .from('document_versions')
      .update({
        status: 'completed',
        is_active: true,
        page_count: pageCount,
      })
      .eq('id', versionData.id)
      .eq('owner_id', ownerId);

    const { data: updatedDoc, error: updateDocError } = await supabase
      .from('documents')
      .update({
        current_version_id: versionData.id,
        status: 'completed',
        updated_at: new Date().toISOString(),
      })
      .eq('id', docData.id)
      .eq('owner_id', ownerId)
      .select()
      .single();

    if (updateDocError || !updatedDoc) {
      throw new AppError('Failed to finalize document status', 500);
    }

    return {
      ...updatedDoc,
      current_version: {
        ...versionData,
        status: 'completed',
        is_active: true,
        page_count: pageCount,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Document processing failed';

    // Clean up any partial chunks
    await supabase
      .from('document_chunks')
      .delete()
      .eq('version_id', versionData.id)
      .eq('owner_id', ownerId);

    await supabase
      .from('document_versions')
      .update({
        status: 'failed',
        is_active: false,
        error_message: message,
      })
      .eq('id', versionData.id)
      .eq('owner_id', ownerId);

    await supabase
      .from('documents')
      .update({
        status: 'failed',
        error_message: message,
        updated_at: new Date().toISOString(),
      })
      .eq('id', docData.id)
      .eq('owner_id', ownerId);

    throw err;
  }
}

export async function replaceDocument(
  ownerId: string,
  documentId: string,
  file: UploadedFileInput
): Promise<DocumentRecord> {
  const supabase = getSupabaseAdmin();
  const env = getEnv();

  // 1. Verify ownership of the document
  const { data: existingDoc, error: findError } = await supabase
    .from('documents')
    .select('*')
    .eq('id', documentId)
    .eq('owner_id', ownerId)
    .single();

  if (findError || !existingDoc) {
    throw new NotFoundError('Document not found');
  }

  // 2. Determine next version number and fetch existing versions for later cleanup
  const { data: existingVersions } = await supabase
    .from('document_versions')
    .select('id, version_number, storage_path, is_active')
    .eq('document_id', documentId)
    .eq('owner_id', ownerId)
    .order('version_number', { ascending: false });

  const maxVersion = existingVersions?.[0]?.version_number ?? 0;
  const nextVersionNumber = maxVersion + 1;
  const storagePath = buildStoragePath(ownerId, file.originalname);

  // 3. Upload new PDF to private storage
  const { error: uploadError } = await supabase.storage
    .from(env.SUPABASE_STORAGE_BUCKET)
    .upload(storagePath, file.buffer, {
      contentType: 'application/pdf',
      upsert: false,
    });

  if (uploadError) {
    throw new AppError(`Failed to upload replacement file: ${uploadError.message}`, 500);
  }

  // 4. Create new version row (is_active: false, status: processing)
  // Note: We do NOT deactivate or delete the old version yet!
  const { data: newVersion, error: versionError } = await supabase
    .from('document_versions')
    .insert({
      document_id: documentId,
      owner_id: ownerId,
      version_number: nextVersionNumber,
      file_name: file.originalname,
      file_size: file.size,
      storage_path: storagePath,
      status: 'processing',
      is_active: false,
    })
    .select()
    .single();

  if (versionError || !newVersion) {
    await supabase.storage.from(env.SUPABASE_STORAGE_BUCKET).remove([storagePath]);
    throw new AppError(`Failed to create replacement version: ${versionError?.message}`, 500);
  }

  // 5. Process new version; only swap active pointers if processing succeeds
  try {
    const pageCount = await processAndIndexVersion(
      ownerId,
      documentId,
      newVersion.id,
      file.buffer
    );

    // Deactivate all previous versions
    await supabase
      .from('document_versions')
      .update({ is_active: false })
      .eq('document_id', documentId)
      .eq('owner_id', ownerId)
      .neq('id', newVersion.id);

    // Activate new version
    await supabase
      .from('document_versions')
      .update({
        status: 'completed',
        is_active: true,
        page_count: pageCount,
      })
      .eq('id', newVersion.id)
      .eq('owner_id', ownerId);

    // Update document pointer
    const { data: updatedDoc, error: updateDocError } = await supabase
      .from('documents')
      .update({
        title: file.originalname,
        current_version_id: newVersion.id,
        status: 'completed',
        error_message: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', documentId)
      .eq('owner_id', ownerId)
      .select()
      .single();

    if (updateDocError || !updatedDoc) {
      throw new AppError('Failed to update document pointer', 500);
    }

    // Clean up old version chunks and old storage files so outdated content cannot be retrieved
    const oldVersionIds = (existingVersions ?? []).map((v) => v.id);
    if (oldVersionIds.length > 0) {
      await supabase
        .from('document_chunks')
        .delete()
        .in('version_id', oldVersionIds)
        .eq('owner_id', ownerId);

      const oldPaths = (existingVersions ?? []).map((v) => v.storage_path).filter(Boolean);
      if (oldPaths.length > 0) {
        await supabase.storage.from(env.SUPABASE_STORAGE_BUCKET).remove(oldPaths);
      }
    }

    return {
      ...updatedDoc,
      current_version: {
        ...newVersion,
        status: 'completed',
        is_active: true,
        page_count: pageCount,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Replacement processing failed';

    // Clean up partial chunks for the failed new version ONLY
    await supabase
      .from('document_chunks')
      .delete()
      .eq('version_id', newVersion.id)
      .eq('owner_id', ownerId);

    await supabase
      .from('document_versions')
      .update({
        status: 'failed',
        is_active: false,
        error_message: message,
      })
      .eq('id', newVersion.id)
      .eq('owner_id', ownerId);

    // Keep the previous valid active version untouched
    throw err;
  }
}

/**
 * Safely re-indexes an existing document using Gemini embeddings.
 * Creates a new inactive version, re-embeds existing chunks (preserving text & page metadata)
 * or re-extracts from storage, and only swaps active pointers on full success.
 */
export async function reindexDocument(
  ownerId: string,
  documentId: string
): Promise<DocumentRecord> {
  const supabase = getSupabaseAdmin();

  const { data: existingDoc, error: findError } = await supabase
    .from('documents')
    .select('*')
    .eq('id', documentId)
    .eq('owner_id', ownerId)
    .single();

  if (findError || !existingDoc) {
    throw new NotFoundError('Document not found');
  }

  const { data: existingVersions } = await supabase
    .from('document_versions')
    .select('*')
    .eq('document_id', documentId)
    .eq('owner_id', ownerId)
    .order('version_number', { ascending: false });

  const sourceVersion =
    existingVersions?.find((v) => v.id === existingDoc.current_version_id) ??
    existingVersions?.[0];

  if (!sourceVersion) {
    throw new NotFoundError('No document version found to re-index');
  }

  const { data: existingChunks, error: chunksError } = await supabase
    .from('document_chunks')
    .select('page_number, chunk_index, content')
    .eq('version_id', sourceVersion.id)
    .eq('owner_id', ownerId)
    .order('chunk_index', { ascending: true });

  if (chunksError || !existingChunks || existingChunks.length === 0) {
    throw new AppError(
      'No existing extracted chunks found for this document. Please upload a new version.',
      422,
      'NO_CHUNKS_TO_REINDEX'
    );
  }

  const maxVersion = existingVersions?.[0]?.version_number ?? 0;
  const nextVersionNumber = maxVersion + 1;

  // Create new version row (is_active: false, status: processing)
  const { data: newVersion, error: versionError } = await supabase
    .from('document_versions')
    .insert({
      document_id: documentId,
      owner_id: ownerId,
      version_number: nextVersionNumber,
      file_name: sourceVersion.file_name,
      file_size: sourceVersion.file_size,
      storage_path: sourceVersion.storage_path,
      page_count: sourceVersion.page_count,
      status: 'processing',
      is_active: false,
    })
    .select()
    .single();

  if (versionError || !newVersion) {
    throw new AppError(`Failed to create re-index version: ${versionError?.message}`, 500);
  }

  try {
    const embeddings = await generateEmbeddings(existingChunks.map((c) => c.content));

    const chunkRows = existingChunks.map((chunk, idx) => ({
      document_id: documentId,
      version_id: newVersion.id,
      owner_id: ownerId,
      page_number: chunk.page_number,
      chunk_index: chunk.chunk_index,
      content: chunk.content,
      embedding: JSON.stringify(embeddings[idx]),
    }));

    for (let i = 0; i < chunkRows.length; i += 100) {
      const batch = chunkRows.slice(i, i + 100);
      const { error: insertError } = await supabase.from('document_chunks').insert(batch);
      if (insertError) {
        throw new AppError(`Failed to store re-indexed chunks: ${insertError.message}`, 500);
      }
    }

    // Deactivate previous versions
    await supabase
      .from('document_versions')
      .update({ is_active: false })
      .eq('document_id', documentId)
      .eq('owner_id', ownerId)
      .neq('id', newVersion.id);

    // Activate new version
    await supabase
      .from('document_versions')
      .update({ status: 'completed', is_active: true })
      .eq('id', newVersion.id)
      .eq('owner_id', ownerId);

    const { data: updatedDoc, error: updateDocError } = await supabase
      .from('documents')
      .update({
        current_version_id: newVersion.id,
        status: 'completed',
        error_message: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', documentId)
      .eq('owner_id', ownerId)
      .select()
      .single();

    if (updateDocError || !updatedDoc) {
      throw new AppError('Failed to finalize re-indexed document', 500);
    }

    // Remove old OpenAI chunks so they are never mixed with Gemini vectors
    const oldVersionIds = (existingVersions ?? []).map((v) => v.id);
    if (oldVersionIds.length > 0) {
      await supabase
        .from('document_chunks')
        .delete()
        .in('version_id', oldVersionIds)
        .eq('owner_id', ownerId);
    }

    return {
      ...updatedDoc,
      current_version: {
        ...newVersion,
        status: 'completed',
        is_active: true,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Re-indexing failed';

    await supabase
      .from('document_chunks')
      .delete()
      .eq('version_id', newVersion.id)
      .eq('owner_id', ownerId);

    await supabase
      .from('document_versions')
      .update({
        status: 'failed',
        is_active: false,
        error_message: message,
      })
      .eq('id', newVersion.id)
      .eq('owner_id', ownerId);

    throw err;
  }
}

export async function listDocuments(ownerId: string): Promise<DocumentRecord[]> {
  const supabase = getSupabaseAdmin();

  const { data: docs, error } = await supabase
    .from('documents')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new AppError(`Failed to list documents: ${error.message}`, 500);
  }

  if (!docs || docs.length === 0) {
    return [];
  }

  const versionIds = docs
    .map((d) => d.current_version_id)
    .filter((id): id is string => Boolean(id));

  const versionsMap = new Map<string, DocumentVersionRecord>();
  if (versionIds.length > 0) {
    const { data: versions } = await supabase
      .from('document_versions')
      .select('*')
      .in('id', versionIds)
      .eq('owner_id', ownerId);

    for (const v of versions ?? []) {
      versionsMap.set(v.id, v as DocumentVersionRecord);
    }
  }

  return docs.map((doc) => ({
    ...(doc as DocumentRecord),
    current_version: doc.current_version_id
      ? versionsMap.get(doc.current_version_id) ?? null
      : null,
  }));
}

export async function getDocument(
  ownerId: string,
  documentId: string
): Promise<DocumentRecord> {
  const supabase = getSupabaseAdmin();

  const { data: doc, error } = await supabase
    .from('documents')
    .select('*')
    .eq('id', documentId)
    .eq('owner_id', ownerId)
    .single();

  if (error || !doc) {
    throw new NotFoundError('Document not found');
  }

  let currentVersion: DocumentVersionRecord | null = null;
  if (doc.current_version_id) {
    const { data: v } = await supabase
      .from('document_versions')
      .select('*')
      .eq('id', doc.current_version_id)
      .eq('owner_id', ownerId)
      .single();
    currentVersion = (v as DocumentVersionRecord) ?? null;
  }

  return {
    ...(doc as DocumentRecord),
    current_version: currentVersion,
  };
}

export async function deleteDocument(ownerId: string, documentId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const env = getEnv();

  // 1. Verify ownership
  const { data: doc, error: findError } = await supabase
    .from('documents')
    .select('id')
    .eq('id', documentId)
    .eq('owner_id', ownerId)
    .single();

  if (findError || !doc) {
    throw new NotFoundError('Document not found');
  }

  // 2. Collect all storage paths for all versions of this document
  const { data: versions } = await supabase
    .from('document_versions')
    .select('storage_path')
    .eq('document_id', documentId)
    .eq('owner_id', ownerId);

  const storagePaths = (versions ?? []).map((v) => v.storage_path).filter(Boolean);

  // 3. Delete document record (cascades to document_versions and document_chunks)
  const { error: deleteError } = await supabase
    .from('documents')
    .delete()
    .eq('id', documentId)
    .eq('owner_id', ownerId);

  if (deleteError) {
    throw new AppError(`Failed to delete document: ${deleteError.message}`, 500);
  }

  // 4. Delete files from private storage
  if (storagePaths.length > 0) {
    const { error: storageError } = await supabase.storage
      .from(env.SUPABASE_STORAGE_BUCKET)
      .remove(storagePaths);
    if (storageError) {
      console.error('Warning: failed to remove storage files during deletion:', storageError);
    }
  }
}
