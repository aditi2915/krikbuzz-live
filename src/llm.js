import { config } from './config.js';

export const llmEnabled = () => config.providers.length > 0;

// Tries each provider in turn. Returns null if all fail, and every caller has a non-AI fallback.
export async function complete(system, user, { timeoutMs = 8000, maxTokens = 800 } = {}) {
  for (const p of config.providers) {
    try {
      const res = await fetch(`${p.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${p.apiKey}` },
        body: JSON.stringify({
          model: p.model, temperature: 0.4, max_tokens: maxTokens,
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
      const text = (await res.json()).choices?.[0]?.message?.content?.trim();
      if (text) return text;
    } catch (e) {
      console.warn(`LLM ${p.model} failed: ${e.message}`);
    }
  }
  return null;
}

export function parseJson(text) {
  try { return JSON.parse(text.match(/\{[\s\S]*\}/)[0]); } catch { return null; }
}
