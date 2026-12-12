import { GoogleGenAI } from '@google/genai';
import { getEnv } from './env.js';
import { AppError } from '../utils/errors.js';

let geminiClient: GoogleGenAI | null = null;

export function getGemini(): GoogleGenAI {
  if (geminiClient) return geminiClient;
  const env = getEnv();
  geminiClient = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  return geminiClient;
}

/**
 * Maps Gemini SDK / HTTP errors to clear, safe AppError messages
 * without exposing API keys or internal stack traces.
 */
export function mapGeminiError(err: unknown, context: string): AppError {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('invalid api key') || lower.includes('401')) {
    return new AppError(
      `${context}: Invalid Gemini API key. Please check GEMINI_API_KEY in your environment.`,
      401,
      'GEMINI_INVALID_KEY'
    );
  }

  if (lower.includes('resource_exhausted') || lower.includes('quota')) {
    return new AppError(
      `${context}: Gemini API quota or free-tier limit reached. Please try again later.`,
      429,
      'GEMINI_QUOTA_EXCEEDED'
    );
  }

  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('too many requests')) {
    return new AppError(
      `${context}: Gemini API rate limit exceeded. Please wait a moment and try again.`,
      429,
      'GEMINI_RATE_LIMIT'
    );
  }

  if (lower.includes('not found') || lower.includes('404') || lower.includes('model')) {
    return new AppError(
      `${context}: Configured Gemini model is unavailable.`,
      503,
      'GEMINI_MODEL_UNAVAILABLE'
    );
  }

  if (
    lower.includes('fetch failed') ||
    lower.includes('network') ||
    lower.includes('econnrefused') ||
    lower.includes('etimedout')
  ) {
    return new AppError(
      `${context}: Network error while communicating with Gemini API.`,
      502,
      'GEMINI_NETWORK_ERROR'
    );
  }

  return new AppError(`${context}: Gemini API request failed.`, 502, 'GEMINI_ERROR');
}
