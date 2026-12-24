const MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.5-flash'
];
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

module.exports = async function handler(req, res) {
  try {
    const key = process.env.GEMINI_API_KEY;
    if (req.method === 'GET') {
      return res.status(200).json({ ok: true, keyPresent: Boolean(key), models: MODELS });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
    if (!key) return res.status(500).json({ error: 'GEMINI_API_KEY is not set on the server' });

    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch (e) { body = null; }
    }
    if (!body || !body.question) return res.status(400).json({ error: 'Missing question' });

    const lang = ['Hindi', 'Punjabi'].includes(body.language) ? body.language : 'English';
    const context = body.results ? JSON.stringify(body.results).slice(0, 4000) : 'none';

    const payload = JSON.stringify({
      systemInstruction: {
        parts: [{
          text: 'You are a friendly tutor for students and farmers learning about satellite data. ' +
                'Explain in plain language, mention uncertainty, never claim causes that satellite ' +
                'data cannot prove, keep answers under 120 words, and reply in ' + lang + '.'
        }]
      },
      contents: [{
        role: 'user',
        parts: [{ text: 'Results data: ' + context + '\n\nQuestion: ' + String(body.question).slice(0, 1500) }]
      }],
      generationConfig: { maxOutputTokens: 1500 }
    });

    const start = Date.now();
    let status = 503;
    let detail = '';

    for (const model of MODELS) {
      if (Date.now() - start > 18000) break;
      try {
        const r = await fetch(`${BASE}/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: payload,
          signal: AbortSignal.timeout(9000)
        });
        const data = await r.json();

        if (r.ok) {
          const parts = data.candidates?.[0]?.content?.parts || [];
          const answer = parts.filter(p => !p.thought).map(p => p.text || '').join('').trim();
          if (answer) return res.status(200).json({ answer, model });
          detail = 'Empty answer';
          continue;
        }

        status = r.status;
        detail = data.error?.message || 'Gemini request failed';
        console.error(model, status, detail);
        if (![404, 429, 500, 503].includes(status)) {
          return res.status(status).json({ error: detail });
        }
      } catch (e) {
        status = 504;
        detail = 'Timed out';
        console.error(model, e.message);
      }
    }

    return res.status(status).json({
      error: 'The AI is busy right now. Please try again in a minute.',
      details: detail
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: String(err.message || err) });
  }
};
