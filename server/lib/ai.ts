import { GoogleGenAI, type GenerateContentConfig } from '@google/genai';
import { config } from '../config.ts';
import { metrics } from '../middleware/metrics.ts';
import { CircuitBreaker } from './circuitBreaker.ts';

export const aiCircuitBreaker = new CircuitBreaker();

let client: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (!config.geminiApiKey) throw new Error('GEMINI_API_KEY is not configured');
  client ??= new GoogleGenAI({
    apiKey: config.geminiApiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' }, timeout: 45_000 },
  });
  return client;
}

/** Tries each configured model in turn, twice, and throws the last error. */
export async function generateText(contents: string, options: GenerateContentConfig = {}): Promise<string> {
  const ai = getClient();
  metrics.aiRequestsCount++;
  let lastError: unknown;
  for (const model of config.geminiModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({ model, contents, config: options });
        return response.text ?? '';
      } catch (err) {
        lastError = err;
        console.warn(`Gemini call failed for ${model} (attempt ${attempt + 1}):`, err instanceof Error ? err.message : err);
        if (attempt === 0) await new Promise((r) => setTimeout(r, 500));
      }
    }
  }
  throw lastError;
}
