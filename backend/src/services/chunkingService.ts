import { ExtractedPage, TextChunk } from '../types/index.js';

export interface ChunkingOptions {
  targetChunkSize?: number;
  maxChunkSize?: number;
  overlapSize?: number;
}

const DEFAULT_TARGET_SIZE = 900;
const DEFAULT_MAX_SIZE = 1200;
const DEFAULT_OVERLAP = 150;

/**
 * Splits extracted PDF pages into meaningful, page-bounded chunks.
 * Never crosses page boundaries so every chunk retains an exact pageNumber.
 */
export function chunkPages(
  pages: ExtractedPage[],
  options: ChunkingOptions = {}
): TextChunk[] {
  const targetSize = options.targetChunkSize ?? DEFAULT_TARGET_SIZE;
  const maxSize = options.maxChunkSize ?? DEFAULT_MAX_SIZE;
  const overlapSize = options.overlapSize ?? DEFAULT_OVERLAP;

  const chunks: TextChunk[] = [];
  let globalChunkIndex = 0;

  for (const page of pages) {
    const pageChunks = splitTextIntoChunks(page.text, targetSize, maxSize, overlapSize);
    for (const content of pageChunks) {
      chunks.push({
        pageNumber: page.pageNumber,
        chunkIndex: globalChunkIndex++,
        content,
      });
    }
  }

  return chunks;
}

function splitTextIntoChunks(
  text: string,
  targetSize: number,
  maxSize: number,
  overlapSize: number
): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxSize) return [cleaned];

  // Split into paragraphs or lines first
  const segments = cleaned
    .split(/\n{2,}|\n/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const chunks: string[] = [];
  let current = '';

  for (const segment of segments) {
    // If a single segment exceeds maxSize, split it by sentences
    if (segment.length > maxSize) {
      if (current.trim().length > 0) {
        chunks.push(current.trim());
        current = '';
      }
      const sentences = segment.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [segment];
      for (const sentence of sentences) {
        const trimmedSentence = sentence.trim();
        if (!trimmedSentence) continue;
        if (current.length + trimmedSentence.length + 1 > maxSize && current.length > 0) {
          chunks.push(current.trim());
          const overlap = current.slice(-overlapSize).trim();
          current = overlap ? `${overlap} ${trimmedSentence}` : trimmedSentence;
        } else {
          current = current ? `${current} ${trimmedSentence}` : trimmedSentence;
        }
      }
      continue;
    }

    const candidate = current ? `${current}\n${segment}` : segment;
    if (candidate.length > targetSize && current.length > 0) {
      chunks.push(current.trim());
      const overlap = current.slice(-overlapSize).trim();
      current = overlap ? `${overlap}\n${segment}` : segment;
    } else {
      current = candidate;
    }
  }

  if (current.trim().length > 0) {
    chunks.push(current.trim());
  }

  return chunks;
}
