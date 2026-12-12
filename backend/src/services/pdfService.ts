import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { ExtractedPage } from '../types/index.js';
import { UnprocessableEntityError } from '../utils/errors.js';

interface TextItemLike {
  str: string;
  transform: number[];
}

/**
 * Extracts text page-by-page from a PDF buffer using pdfjs-dist.
 * Reconstructs lines by y-coordinate to preserve table row/column relationships
 * as well as paragraph structure, while strictly preserving page boundaries.
 */
export async function extractPdfPages(buffer: Buffer): Promise<{
  pages: ExtractedPage[];
  pageCount: number;
}> {
  const uint8Array = new Uint8Array(buffer);

  let pdfDoc: pdfjsLib.PDFDocumentProxy;
  try {
    const loadingTask = pdfjsLib.getDocument({
      data: uint8Array,
      useSystemFonts: true,
      disableFontFace: true,
      verbosity: 0,
    });
    pdfDoc = await loadingTask.promise;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown PDF parsing error';
    throw new UnprocessableEntityError(`Failed to parse PDF file: ${message}`, 'PDF_PARSE_ERROR');
  }

  const pageCount = pdfDoc.numPages;
  if (pageCount === 0) {
    throw new UnprocessableEntityError('PDF contains no pages', 'EMPTY_PDF');
  }

  const pages: ExtractedPage[] = [];
  let totalNonWhitespaceChars = 0;

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const textContent = await page.getTextContent();

    // Group text items into lines by vertical (y) position
    const linesMap = new Map<number, Array<{ x: number; str: string }>>();
    const Y_TOLERANCE = 3;

    for (const rawItem of textContent.items) {
      if (!('str' in rawItem) || !('transform' in rawItem)) continue;
      const item = rawItem as TextItemLike;
      const str = item.str;
      if (!str || str.trim().length === 0) continue;

      const x = item.transform[4] ?? 0;
      const y = item.transform[5] ?? 0;

      // Find an existing line within Y_TOLERANCE
      let matchedY: number | null = null;
      for (const existingY of linesMap.keys()) {
        if (Math.abs(existingY - y) <= Y_TOLERANCE) {
          matchedY = existingY;
          break;
        }
      }

      const targetY = matchedY ?? y;
      const lineItems = linesMap.get(targetY) ?? [];
      lineItems.push({ x, str });
      linesMap.set(targetY, lineItems);
    }

    // Sort lines top-to-bottom (descending y in PDF coordinate space)
    const sortedYs = Array.from(linesMap.keys()).sort((a, b) => b - a);
    const lineStrings: string[] = [];

    for (const y of sortedYs) {
      const items = linesMap.get(y)!;
      // Sort items left-to-right
      items.sort((a, b) => a.x - b.x);
      const lineText = items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();
      if (lineText.length > 0) {
        lineStrings.push(lineText);
      }
    }

    const pageText = lineStrings.join('\n').trim();
    totalNonWhitespaceChars += pageText.replace(/\s+/g, '').length;

    if (pageText.length > 0) {
      pages.push({
        pageNumber: pageNum,
        text: pageText,
      });
    }
  }

  if (totalNonWhitespaceChars < 20) {
    throw new UnprocessableEntityError(
      'No extractable text found in PDF. Scanned or image-only PDFs are not supported without OCR.',
      'NO_EXTRACTABLE_TEXT'
    );
  }

  return { pages, pageCount };
}
