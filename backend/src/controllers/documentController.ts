import { Response, NextFunction } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../types/index.js';
import { BadRequestError, UnauthorizedError } from '../utils/errors.js';
import * as documentService from '../services/documentService.js';

const uuidSchema = z.string().uuid('Invalid document ID format');

function validatePdfFile(file: Express.Multer.File | undefined): Express.Multer.File {
  if (!file) {
    throw new BadRequestError('A PDF file is required', 'MISSING_FILE');
  }

  const isPdfMime = file.mimetype === 'application/pdf';
  const isPdfExt = file.originalname.toLowerCase().endsWith('.pdf');
  const hasPdfMagicBytes = file.buffer.subarray(0, 5).toString('ascii') === '%PDF-';

  if (!isPdfMime || !isPdfExt || !hasPdfMagicBytes) {
    throw new BadRequestError('Only valid PDF files are allowed', 'INVALID_FILE_TYPE');
  }

  if (file.size === 0) {
    throw new BadRequestError('Uploaded PDF file is empty', 'EMPTY_FILE');
  }

  return file;
}

export async function uploadDocumentHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const file = validatePdfFile(req.file);

    const document = await documentService.uploadDocument(req.user.id, {
      originalname: file.originalname,
      buffer: file.buffer,
      size: file.size,
      mimetype: file.mimetype,
    });

    res.status(201).json({ document });
  } catch (err) {
    next(err);
  }
}

export async function listDocumentsHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const documents = await documentService.listDocuments(req.user.id);
    res.status(200).json({ documents });
  } catch (err) {
    next(err);
  }
}

export async function getDocumentHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const documentId = uuidSchema.parse(req.params.id);
    const document = await documentService.getDocument(req.user.id, documentId);
    res.status(200).json({ document });
  } catch (err) {
    next(err);
  }
}

export async function replaceDocumentHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const documentId = uuidSchema.parse(req.params.id);
    const file = validatePdfFile(req.file);

    const document = await documentService.replaceDocument(req.user.id, documentId, {
      originalname: file.originalname,
      buffer: file.buffer,
      size: file.size,
      mimetype: file.mimetype,
    });

    res.status(200).json({ document });
  } catch (err) {
    next(err);
  }
}

export async function deleteDocumentHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const documentId = uuidSchema.parse(req.params.id);
    await documentService.deleteDocument(req.user.id, documentId);
    res.status(200).json({ message: 'Document deleted successfully' });
  } catch (err) {
    next(err);
  }
}

export async function reindexDocumentHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const documentId = uuidSchema.parse(req.params.id);
    const document = await documentService.reindexDocument(req.user.id, documentId);
    res.status(200).json({ document });
  } catch (err) {
    next(err);
  }
}
