import { describe, it, expect } from 'vitest';
import { chunkPages } from '../src/services/chunkingService.js';

describe('chunkPages', () => {
  it('preserves page boundaries and assigns sequential chunkIndex', () => {
    const pages = [
      { pageNumber: 1, text: 'Page one content. Short paragraph.' },
      { pageNumber: 2, text: 'Page two content. Another short paragraph.' },
    ];

    const chunks = chunkPages(pages);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toEqual({
      pageNumber: 1,
      chunkIndex: 0,
      content: 'Page one content. Short paragraph.',
    });
    expect(chunks[1]).toEqual({
      pageNumber: 2,
      chunkIndex: 1,
      content: 'Page two content. Another short paragraph.',
    });
  });

  it('splits long pages into multiple chunks without losing pageNumber', () => {
    const longText = Array.from({ length: 20 }, (_, i) => `Sentence number ${i + 1} with enough words to exceed the target chunk size.`).join('\n');
    const chunks = chunkPages([{ pageNumber: 5, text: longText }], {
      targetChunkSize: 300,
      maxChunkSize: 400,
      overlapSize: 50,
    });

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.pageNumber).toBe(5);
      expect(chunk.content.length).toBeGreaterThan(0);
    }
  });

  it('returns empty array for empty pages', () => {
    const chunks = chunkPages([{ pageNumber: 1, text: '   ' }]);
    expect(chunks).toEqual([]);
  });
});
