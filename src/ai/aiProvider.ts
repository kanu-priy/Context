import { AiProviderMode, AiSettings } from '../app/types';

export class AiUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiUnavailableError';
  }
}

export interface AiCapabilityStatus {
  chromeBuiltinAvailable: boolean;
  configuredProvider: AiProviderMode;
  readyForInference: boolean;
  reason?: string;
}

interface ChromeLanguageModelGlobal {
  availability?: () => Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>;
  create?: (opts?: { systemPrompt?: string }) => Promise<{
    prompt: (text: string) => Promise<string>;
    destroy?: () => void;
  }>;
}

function getChromeLanguageModelApi(): ChromeLanguageModelGlobal | null {
  const g = globalThis as unknown as {
    LanguageModel?: ChromeLanguageModelGlobal;
    ai?: { languageModel?: ChromeLanguageModelGlobal };
  };
  if (g.LanguageModel?.create) return g.LanguageModel;
  if (g.ai?.languageModel?.create) return g.ai.languageModel;
  return null;
}

export async function detectAiCapabilities(aiSettings: AiSettings): Promise<AiCapabilityStatus> {
  const lm = getChromeLanguageModelApi();
  let chromeBuiltinAvailable = false;
  if (lm) {
    try {
      const avail = lm.availability ? await lm.availability() : 'available';
      chromeBuiltinAvailable = avail === 'available';
    } catch {
      chromeBuiltinAvailable = false;
    }
  }

  if (aiSettings.provider === 'disabled') {
    return {
      chromeBuiltinAvailable,
      configuredProvider: 'disabled',
      readyForInference: false,
      reason: 'AI assistance is disabled in Settings. Using deterministic local Context engine.'
    };
  }

  if (aiSettings.provider === 'chrome_builtin') {
    return {
      chromeBuiltinAvailable,
      configuredProvider: 'chrome_builtin',
      readyForInference: chromeBuiltinAvailable,
      reason: chromeBuiltinAvailable
        ? undefined
        : 'Chrome Built-in AI (LanguageModel) is unavailable on this browser build.'
    };
  }

  if (aiSettings.provider === 'local_ollama') {
    return {
      chromeBuiltinAvailable,
      configuredProvider: 'local_ollama',
      readyForInference: Boolean(aiSettings.ollamaEndpoint?.trim()),
      reason: aiSettings.ollamaEndpoint?.trim()
        ? undefined
        : 'Configure a local Ollama URL (e.g., http://localhost:11434).'
    };
  }

  if (!aiSettings.externalConsentGranted) {
    return {
      chromeBuiltinAvailable,
      configuredProvider: aiSettings.provider,
      readyForInference: false,
      reason: 'Explicit external transmission consent is required before calling cloud AI providers.'
    };
  }

  if (!aiSettings.apiKey?.trim()) {
    return {
      chromeBuiltinAvailable,
      configuredProvider: aiSettings.provider,
      readyForInference: false,
      reason: 'API key not provided in Settings.'
    };
  }

  return {
    chromeBuiltinAvailable,
    configuredProvider: aiSettings.provider,
    readyForInference: true
  };
}

/**
 * Executes a bounded structured-JSON prompt against the configured local or consented BYO provider.
 */
export async function runStructuredAiPrompt(params: {
  aiSettings: AiSettings;
  systemPrompt: string;
  userPrompt: string;
  timeoutMs?: number;
}): Promise<{ rawText: string; providerUsed: AiProviderMode }> {
  const { aiSettings, systemPrompt, userPrompt, timeoutMs = 7000 } = params;

  if (aiSettings.provider === 'disabled') {
    throw new AiUnavailableError('AI provider is disabled.');
  }

  if (aiSettings.provider === 'chrome_builtin') {
    const lm = getChromeLanguageModelApi();
    if (!lm?.create) {
      throw new AiUnavailableError('Chrome Built-in AI is unavailable on this device.');
    }
    const avail = lm.availability ? await lm.availability().catch(() => 'unavailable') : 'available';
    if (avail !== 'available') {
      throw new AiUnavailableError(`Chrome Built-in AI status is ${avail}.`);
    }
    const session = await lm.create({ systemPrompt });
    try {
      const result = await Promise.race([
        session.prompt(userPrompt),
        new Promise<string>((_, reject) =>
          setTimeout(() => reject(new AiUnavailableError('Chrome Built-in AI timed out.')), timeoutMs)
        )
      ]);
      return { rawText: result, providerUsed: 'chrome_builtin' };
    } finally {
      session.destroy?.();
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (aiSettings.provider === 'local_ollama') {
      const baseUrl = (aiSettings.ollamaEndpoint || 'http://localhost:11434').replace(/\/+$/, '');
      const model = aiSettings.ollamaModel || 'llama3.2';
      const resp = await fetch(`${baseUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          prompt: `${systemPrompt}\n\n${userPrompt}`,
          format: 'json',
          stream: false
        })
      });
      if (!resp.ok) {
        throw new AiUnavailableError(`Ollama returned HTTP ${resp.status}.`);
      }
      const data = (await resp.json()) as { response?: string };
      if (!data.response) {
        throw new AiUnavailableError('Ollama returned an empty response.');
      }
      return { rawText: data.response, providerUsed: 'local_ollama' };
    }

    if (!aiSettings.externalConsentGranted) {
      throw new AiUnavailableError('External AI transmission consent has not been granted.');
    }
    const apiKey = aiSettings.apiKey?.trim();
    if (!apiKey) {
      throw new AiUnavailableError('API key missing for external AI provider.');
    }

    if (aiSettings.provider === 'byo_openai') {
      const model = aiSettings.customModel?.trim() || 'gpt-4o-mini';
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ]
        })
      });
      if (!resp.ok) {
        throw new AiUnavailableError(`OpenAI request failed (HTTP ${resp.status}).`);
      }
      const json = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = json.choices?.[0]?.message?.content;
      if (!text) throw new AiUnavailableError('Empty OpenAI completion.');
      return { rawText: text, providerUsed: 'byo_openai' };
    }

    if (aiSettings.provider === 'byo_gemini') {
      const model = aiSettings.customModel?.trim() || 'gemini-2.0-flash';
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: 'application/json'
            }
          })
        }
      );
      if (!resp.ok) {
        throw new AiUnavailableError(`Gemini request failed (HTTP ${resp.status}).`);
      }
      const json = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new AiUnavailableError('Empty Gemini completion.');
      return { rawText: text, providerUsed: 'byo_gemini' };
    }

    throw new AiUnavailableError('Unsupported AI provider configured.');
  } catch (err) {
    if (err instanceof AiUnavailableError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AiUnavailableError('AI request timed out cleanly.');
    }
    throw new AiUnavailableError(
      err instanceof Error ? err.message : 'AI provider could not be reached.'
    );
  } finally {
    clearTimeout(timer);
  }
}
