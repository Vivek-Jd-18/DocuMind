import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../middleware/auth.js';
import {
  uploadDocumentHandler,
  listDocumentsHandler,
  getDocumentHandler,
  replaceDocumentHandler,
  deleteDocumentHandler,
  reindexDocumentHandler,
} from '../controllers/documentController.js';

const MAX_FILE_SIZE_BYTES = Number(process.env.MAX_FILE_SIZE_MB || 20) * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
});

const router = Router();

router.use(requireAuth);

router.get('/', listDocumentsHandler);
router.post('/upload', upload.single('file'), uploadDocumentHandler);
router.get('/:id', getDocumentHandler);
router.put('/:id/replace', upload.single('file'), replaceDocumentHandler);
router.post('/:id/reindex', reindexDocumentHandler);
router.delete('/:id', deleteDocumentHandler);

export default router;
