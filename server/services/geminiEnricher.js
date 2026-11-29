export async function transcribeWithGeminiAudio({ audioBuffer, mimeType, apiKey, model }) {
  const key = (apiKey || '').trim();
  if (!key || !audioBuffer?.length) return '';

  const targetModel = (model || 'gemini-flash-lite-latest').trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(key)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: 'Transcribe this Indian Medical Representative Hinglish/English voice note accurately in English script. Preserve exact doctor/chemist names, localities (e.g. Baner, Kothrud, Civil Lines), medicine brands (Pan-40, Azithral 500, Dolo 650, Telma 40, Augmentin 625, Montair LC, Shelcal 500, Razo-D), exact strip/sample/box numbers (including Hindi words like ek, do, teen, char, paanch), side effects (acidity, dizziness, rash), and follow-up day. Return ONLY the plain transcript text.',
              },
              {
                inlineData: {
                  mimeType: mimeType || 'audio/webm',
                  data: audioBuffer.toString('base64'),
                },
              },
            ],
          },
        ],
        generationConfig: { temperature: 0.0 },
      }),
    });

    if (!res.ok) return '';
    const payload = await res.json();
    return String(payload?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
  } catch {
    return '';
  } finally {
    clearTimeout(timeout);
  }
}

export async function enrichWithGemini({ transcript, parsedLocal, apiKey, model }) {
  const key = (apiKey || '').trim();
  if (!key) return { enriched: parsedLocal, engine: 'local-zero-key' };

  const targetModel = (model || 'gemini-flash-lite-latest').trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(key)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const prompt = [
      'You are an assistant for Indian pharmaceutical Medical Representatives (MRs).',
      'Given the Hinglish visit note below, return ONLY valid JSON refining contactName, locality, safetyTip, and concise whatsappMessage.',
      `Transcript: "${transcript}"`,
      `Local baseline: ${JSON.stringify({ visit: parsedLocal.visit, products: parsedLocal.products, followUp: parsedLocal.followUp, safetyAlert: parsedLocal.safetyAlert })}`,
    ].join('\n');

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              contactName: { type: 'STRING' },
              locality: { type: 'STRING' },
              followUpWhen: { type: 'STRING' },
              whatsappMessage: { type: 'STRING' },
            },
            required: ['contactName', 'locality', 'followUpWhen', 'whatsappMessage'],
          },
        },
      }),
    });

    if (!res.ok) {
      return { enriched: parsedLocal, engine: 'local-zero-key-fallback' };
    }

    const payload = await res.json();
    const rawJson = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson) return { enriched: parsedLocal, engine: 'local-zero-key-fallback' };

    const ai = JSON.parse(rawJson);
    const merged = {
      ...parsedLocal,
      visit: {
        ...parsedLocal.visit,
        contactName: String(ai.contactName || parsedLocal.visit.contactName).slice(0, 80),
        locality: String(ai.locality || parsedLocal.visit.locality).slice(0, 60),
      },
      followUp: {
        ...parsedLocal.followUp,
        when: String(ai.followUpWhen || parsedLocal.followUp.when).slice(0, 60),
      },
      whatsappMessage: String(ai.whatsappMessage || parsedLocal.whatsappMessage).slice(0, 800),
    };

    return { enriched: merged, engine: `gemini-live (${targetModel})` };
  } catch {
    return { enriched: parsedLocal, engine: 'local-zero-key-fallback' };
  } finally {
    clearTimeout(timeout);
  }
}
