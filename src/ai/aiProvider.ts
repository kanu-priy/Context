import { AiProviderMode, AiSettings } from '../app/types';

export class AiUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiUnavailableError';
  }
}

export type ChromeBuiltinAvailabilityState =
  | 'available'
  | 'downloadable'
  | 'downloading'
  | 'unavailable';

export interface AiCapabilityStatus {
  chromeBuiltinAvailable: boolean;
  chromeBuiltinState: ChromeBuiltinAvailabilityState;
  configuredProvider: AiProviderMode;
  readyForInference: boolean;
  activeEngineLabel: string;
  reason?: string;
}

interface ChromeLanguageModelGlobal {
  availability?: () => Promise<ChromeBuiltinAvailabilityState>;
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

export function hasChromeLanguageModelApi(): boolean {
  return Boolean(getChromeLanguageModelApi());
}

/**
 * Initiates a Chrome Built-in AI model download from an explicit user gesture when available.
 */
export async function enableChromeBuiltinModel(): Promise<{
  ok: boolean;
  state: ChromeBuiltinAvailabilityState;
  message: string;
}> {
  const lm = getChromeLanguageModelApi();
  if (!lm?.create) {
    return {
      ok: false,
      state: 'unavailable',
      message: "Enhanced browser AI isn't available on this browser. Context's smart features will continue working."
    };
  }
  try {
    const avail: ChromeBuiltinAvailabilityState = lm.availability
      ? await lm.availability().catch(() => 'unavailable')
      : 'available';
    if (avail === 'unavailable') {
      return {
        ok: false,
        state: 'unavailable',
        message: "Enhanced browser AI isn't available on this browser. Context's smart features will continue working."
      };
    }
    const session = await lm.create();
    session.destroy?.();
    const after: ChromeBuiltinAvailabilityState = lm.availability
      ? await lm.availability().catch(() => 'available')
      : 'available';
    return {
      ok: after === 'available',
      state: after,
      message:
        after === 'available'
          ? 'Built-in browser AI is active on your device.'
          : 'Downloading built-in browser AI in the background. Smart features continue working.'
    };
  } catch {
    return {
      ok: false,
      state: 'unavailable',
      message: "Couldn't download enhanced browser AI right now. Context's smart features will continue working."
    };
  }
}

export async function detectAiCapabilities(aiSettings: AiSettings): Promise<AiCapabilityStatus> {
  const lm = getChromeLanguageModelApi();
  let chromeBuiltinAvailable = false;
  let chromeBuiltinState: ChromeBuiltinAvailabilityState = 'unavailable';
  if (lm) {
    try {
      const avail = lm.availability ? await lm.availability() : 'available';
      chromeBuiltinState = avail;
      chromeBuiltinAvailable = avail === 'available';
    } catch {
      chromeBuiltinState = 'unavailable';
      chromeBuiltinAvailable = false;
    }
  }

  if (aiSettings.provider === 'auto') {
    return {
      chromeBuiltinAvailable,
      chromeBuiltinState,
      configuredProvider: 'auto',
      readyForInference: chromeBuiltinAvailable,
      activeEngineLabel: chromeBuiltinAvailable ? 'Built-in browser AI' : 'Built-in smart assistance',
      reason:
        chromeBuiltinState === 'available'
          ? 'Automatic on-device browser AI is active to refine summaries and suggestions.'
          : chromeBuiltinState === 'downloadable'
            ? 'Your browser supports free on-device AI. Enable it anytime below; built-in smart features are already running.'
            : chromeBuiltinState === 'downloading'
              ? 'Downloading your browser AI model in the background. Smart features continue working.'
              : "Enhanced AI isn't available on this browser. Context's smart features will continue working."
    };
  }

  if (aiSettings.provider === 'disabled') {
    return {
      chromeBuiltinAvailable,
      chromeBuiltinState,
      configuredProvider: 'disabled',
      readyForInference: false,
      activeEngineLabel: 'Built-in smart assistance',
      reason: "Using Context's built-in assistance. Enhanced AI services are turned off."
    };
  }

  if (aiSettings.provider === 'chrome_builtin') {
    return {
      chromeBuiltinAvailable,
      chromeBuiltinState,
      configuredProvider: 'chrome_builtin',
      readyForInference: chromeBuiltinAvailable,
      activeEngineLabel: chromeBuiltinAvailable ? 'Built-in browser AI' : 'Built-in smart assistance',
      reason: chromeBuiltinAvailable
        ? 'Built-in browser AI is active on your device.'
        : chromeBuiltinState === 'downloadable'
          ? 'Your browser supports free on-device AI. Click below to enable it.'
          : chromeBuiltinState === 'downloading'
            ? 'Downloading your browser AI model in the background. Smart features continue working.'
            : "Enhanced AI isn't available on this browser. Context's smart features will continue working."
    };
  }

  if (aiSettings.provider === 'local_ollama') {
    const hasUrl = Boolean(aiSettings.ollamaEndpoint?.trim());
    return {
      chromeBuiltinAvailable,
      chromeBuiltinState,
      configuredProvider: 'local_ollama',
      readyForInference: hasUrl,
      activeEngineLabel: 'Local AI (Ollama)',
      reason: hasUrl
        ? undefined
        : 'Add your local Ollama address (such as http://localhost:11434) to connect.'
    };
  }

  if (!aiSettings.externalConsentGranted) {
    return {
      chromeBuiltinAvailable,
      chromeBuiltinState,
      configuredProvider: aiSettings.provider,
      readyForInference: false,
      activeEngineLabel: aiSettings.provider === 'byo_openai' ? 'OpenAI' : 'Google Gemini',
      reason: 'Confirm the privacy disclosure below before connecting this AI service.'
    };
  }

  if (!aiSettings.apiKey?.trim()) {
    return {
      chromeBuiltinAvailable,
      chromeBuiltinState,
      configuredProvider: aiSettings.provider,
      readyForInference: false,
      activeEngineLabel: aiSettings.provider === 'byo_openai' ? 'OpenAI' : 'Google Gemini',
      reason: 'Enter your API key to connect this AI service.'
    };
  }

  return {
    chromeBuiltinAvailable,
    chromeBuiltinState,
    configuredProvider: aiSettings.provider,
    readyForInference: true,
    activeEngineLabel: aiSettings.provider === 'byo_openai' ? 'OpenAI' : 'Google Gemini'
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
    throw new AiUnavailableError("Using Context's built-in assistance.");
  }

  if (aiSettings.provider === 'auto' || aiSettings.provider === 'chrome_builtin') {
    const lm = getChromeLanguageModelApi();
    if (!lm?.create) {
      throw new AiUnavailableError(
        "Enhanced AI isn't available on this browser. Context's smart features will continue working."
      );
    }
    const avail = lm.availability ? await lm.availability().catch(() => 'unavailable') : 'available';
    if (avail !== 'available') {
      throw new AiUnavailableError(
        "Enhanced browser AI isn't ready yet. Context's smart features will continue working."
      );
    }
    const session = await lm.create({ systemPrompt });
    try {
      const result = await Promise.race([
        session.prompt(userPrompt),
        new Promise<string>((_, reject) =>
          setTimeout(
            () => reject(new AiUnavailableError("Built-in browser AI took too long. Using Context's built-in assistance.")),
            timeoutMs
          )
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
        throw new AiUnavailableError("Couldn't reach Ollama on your computer. Make sure it is running and check your settings.");
      }
      const data = (await resp.json()) as { response?: string };
      if (!data.response) {
        throw new AiUnavailableError("Ollama didn't return a usable response. Using Context's built-in assistance.");
      }
      return { rawText: data.response, providerUsed: 'local_ollama' };
    }

    if (!aiSettings.externalConsentGranted) {
      throw new AiUnavailableError('Confirm the privacy disclosure in Settings before sending data externally.');
    }
    const apiKey = aiSettings.apiKey?.trim();
    if (!apiKey) {
      throw new AiUnavailableError('Add your API key in Settings to connect this AI service.');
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
        throw new AiUnavailableError("Couldn't connect to your AI service. Check your connection and settings.");
      }
      const json = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = json.choices?.[0]?.message?.content;
      if (!text) throw new AiUnavailableError("Your AI service returned an empty reply. Using Context's built-in assistance.");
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
        throw new AiUnavailableError("Couldn't connect to your AI service. Check your connection and settings.");
      }
      const json = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new AiUnavailableError("Your AI service returned an empty reply. Using Context's built-in assistance.");
      return { rawText: text, providerUsed: 'byo_gemini' };
    }

    throw new AiUnavailableError("This AI option isn't recognized. Using Context's built-in assistance.");
  } catch (err) {
    if (err instanceof AiUnavailableError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AiUnavailableError("The AI service took too long to respond. Using Context's built-in assistance.");
    }
    throw new AiUnavailableError("Couldn't connect to your AI service. Check your connection and settings.");
  } finally {
    clearTimeout(timer);
  }
}
