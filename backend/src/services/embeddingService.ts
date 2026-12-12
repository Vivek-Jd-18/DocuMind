import { getGemini, mapGeminiError } from '../config/gemini.js';
import { getEnv } from '../config/env.js';
import { AppError } from '../utils/errors.js';

const BATCH_SIZE = 50;

/**
 * Generates embeddings for an array of text strings using Google Gemini's
 * gemini-embedding-001 model with explicit 1536-dimensional output.
 */
export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const ai = getGemini();
  const env = getEnv();
  const expectedDimensions = env.GEMINI_EMBEDDING_DIMENSIONS;
  const allEmbeddings: number[][] = [];

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE);

    let response;
    try {
      response = await ai.models.embedContent({
        model: env.GEMINI_EMBEDDING_MODEL,
        contents: batch,
        config: {
          outputDimensionality: expectedDimensions,
        },
      });
    } catch (err) {
      throw mapGeminiError(err, 'Embedding generation failed');
    }

    const embeddings = response.embeddings ?? [];
    if (embeddings.length !== batch.length) {
      throw new AppError(
        `Embedding count mismatch: expected ${batch.length}, received ${embeddings.length}`,
        502,
        'EMBEDDING_COUNT_MISMATCH'
      );
    }

    for (const item of embeddings) {
      const values = item.values;
      if (!values || values.length !== expectedDimensions) {
        throw new AppError(
          `Invalid embedding dimensions: expected ${expectedDimensions}, received ${values?.length ?? 0}`,
          502,
          'INVALID_EMBEDDING_DIMENSIONS'
        );
      }
      allEmbeddings.push(values);
    }
  }

  return allEmbeddings;
}

export async function generateSingleEmbedding(text: string): Promise<number[]> {
  const [embedding] = await generateEmbeddings([text]);
  if (!embedding) {
    throw new AppError('Failed to generate embedding for query', 502, 'EMPTY_EMBEDDING');
  }
  return embedding;
}
