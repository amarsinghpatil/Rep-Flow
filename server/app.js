import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { parseVisitTranscript } from './services/mrParser.js';
import { createInventoryStore } from './services/inventoryStore.js';
import { enrichWithGemini, transcribeWithGeminiAudio } from './services/geminiEnricher.js';

const ALLOWED_AUDIO_MIME = new Set([
  'audio/webm',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
]);

const EXT_TO_AUDIO_MIME = {
  '.wav': 'audio/wav',
  '.webm': 'audio/webm',
  '.ogg': 'audio/ogg',
  '.mp4': 'audio/mp4',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
};

function resolveAudioMime(file) {
  const raw = String(file?.mimetype || '').split(';')[0].trim().toLowerCase();
  if (ALLOWED_AUDIO_MIME.has(raw)) return raw;
  if (!raw || raw === 'application/octet-stream') {
    const name = String(file?.originalname || '').toLowerCase();
    const match = Object.entries(EXT_TO_AUDIO_MIME).find(([ext]) => name.endsWith(ext));
    if (match) return match[1];
  }
  return raw;
}

function createRateLimiter(maxPerMinute = 40) {
  const hits = new Map();
  return (req, res, next) => {
    const ip = req.ip || 'local';
    const now = Date.now();
    const record = hits.get(ip);
    if (!record || now - record.windowStart > 60_000) {
      hits.set(ip, { windowStart: now, count: 1 });
      return next();
    }
    record.count += 1;
    if (record.count > maxPerMinute) {
      return res.status(429).json({
        success: false,
        error: 'Rate limit exceeded. Please wait a minute before sending more voice logs.',
      });
    }
    return next();
  };
}

export function createApp(options = {}) {
  const app = express();
  const store = createInventoryStore({ persist: options.persist ?? true });
  const envApiKey = options.geminiApiKey ?? process.env.GEMINI_API_KEY ?? '';
  const sttServiceUrl = options.sttServiceUrl ?? process.env.STT_SERVICE_URL ?? 'http://stt:8000';
  const rateLimit = createRateLimiter(options.maxRequestsPerMinute ?? 40);

  const allowedOrigin = options.allowedOrigin ?? process.env.ALLOWED_ORIGIN;
  app.use(
    cors({
      origin: allowedOrigin ? allowedOrigin.split(',').map((s) => s.trim()) : '*',
    })
  );

  // Basic hardening headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 4 * 1024 * 1024 },
  });

  app.get('/api/health', async (_req, res) => {
    const geminiConfigured = Boolean(envApiKey.trim());
    let sttReachable = false;
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 1200);
      const r = await fetch(`${sttServiceUrl}/health`, { signal: controller.signal });
      clearTimeout(t);
      sttReachable = r.ok;
    } catch {
      sttReachable = false;
    }

    res.json({
      ok: true,
      service: 'repflow-api',
      geminiConfigured,
      mode: geminiConfigured ? 'gemini-plus-local' : 'local-zero-key',
      keyStatusMessage: geminiConfigured
        ? 'Gemini API key configured'
        : 'GEMINI_API_KEY not set — running 100% Local Zero-Key Engine',
      sttReachable,
    });
  });

  app.get('/api/dashboard', (_req, res) => {
    res.json({ ok: true, dashboard: store.getDashboard() });
  });

  app.get('/api/export-csv', (_req, res) => {
    const visits = store.getDashboard().visits || [];
    const rows = [
      ['Date', 'Contact', 'Type', 'Locality', 'Products', 'SafetyAlert', 'FollowUp'],
      ...visits.map((v) => [
        v.createdAt,
        v.visit?.contactName,
        v.visit?.contactType,
        v.visit?.locality,
        (v.products || []).map((p) => `${p.brand} (${p.samplesGiven}s/${p.orderQty}b)`).join('; '),
        v.safetyAlert?.flagged ? v.safetyAlert.triggers.join('; ') : 'None',
        v.followUp?.when,
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c || '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const filename = `repflow-dcr-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(`\uFEFF${csv}`);
  });

  app.post('/api/reset', (_req, res) => {
    res.json({ ok: true, dashboard: store.reset() });
  });

  app.post('/api/inventory', (req, res) => {
    const brand = String(req.body?.brand || '').trim();
    const molecule = String(req.body?.molecule || '').trim();
    const stock = Number(req.body?.stock);
    if (!brand || !Number.isFinite(stock) || stock < 1) {
      return res.status(400).json({
        success: false,
        error: 'Enter a valid medicine name and positive strip count.',
      });
    }
    const dashboard = store.upsertMedicine({ brand, molecule, stock });
    if (!dashboard) {
      return res.status(400).json({ success: false, error: 'Could not save medicine.' });
    }
    return res.json({ success: true, dashboard });
  });

  app.patch('/api/visits/:id', (req, res) => {
    const updated = store.updateVisit(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Visit not found' });
    }
    return res.json({ success: true, ...updated });
  });

  app.delete('/api/visits/:id', (req, res) => {
    const dashboard = store.deleteVisit(req.params.id);
    if (!dashboard) {
      return res.status(404).json({ success: false, error: 'Visit not found' });
    }
    return res.json({ success: true, dashboard });
  });

  app.post('/api/process-voice', rateLimit, async (req, res, next) => {
    try {
      const transcript = String(req.body?.transcript || '').trim();
      const feedbackLang = String(req.body?.feedbackLang || 'hi-IN');
      const byokKey = String(req.headers['x-gemini-key'] || '').trim();

      if (!transcript) {
        return res.status(400).json({ success: false, error: 'Spoken transcript cannot be empty.' });
      }

      const localParsed = parseVisitTranscript(transcript, feedbackLang, store.getDashboard().inventory);
      const { enriched, engine } = await enrichWithGemini({
        transcript,
        parsedLocal: localParsed,
        apiKey: byokKey || envApiKey,
        model: process.env.GEMINI_MODEL,
      });

      const { entry, dashboard } = store.recordVisit(enriched);
      return res.json({ success: true, engine, data: entry, dashboard });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/process-audio', rateLimit, upload.single('audio'), async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, error: 'Missing audio file upload.' });
      }

      const cleanMime = resolveAudioMime(req.file);
      if (!ALLOWED_AUDIO_MIME.has(cleanMime)) {
        return res.status(400).json({
          success: false,
          error: `Unsupported audio type (${cleanMime || 'unknown'}). Use webm, wav, ogg, or mp4.`,
        });
      }

      const feedbackLang = String(req.body?.feedbackLang || 'hi-IN');
      const captionFallback = String(req.body?.caption || '').trim();
      const preferCaption = String(req.body?.preferCaption || '') === 'true';
      const byokKey = String(req.headers['x-gemini-key'] || '').trim();
      const activeKey = byokKey || envApiKey;

      let transcript = '';
      let sttUsed = 'local-whisper';

      // When Gemini key is available, try direct multimodal audio transcription first for Hinglish accuracy
      if (activeKey) {
        const geminiTranscript = await transcribeWithGeminiAudio({
          audioBuffer: req.file.buffer,
          mimeType: cleanMime,
          apiKey: activeKey,
          model: process.env.GEMINI_MODEL,
        });
        if (geminiTranscript) {
          transcript = geminiTranscript;
          sttUsed = 'gemini-audio';
        }
      }

      // Otherwise (or if Gemini audio unavailable), call local Zero-Key faster-whisper container
      if (!transcript) {
        try {
          const form = new FormData();
          const ext = cleanMime.includes('wav') ? 'wav' : 'webm';
          form.append('audio', new Blob([req.file.buffer], { type: cleanMime }), `visit.${ext}`);

          const controller = new AbortController();
          const t = setTimeout(() => controller.abort(), 20000);
          const sttRes = await fetch(`${sttServiceUrl}/transcribe`, {
            method: 'POST',
            body: form,
            signal: controller.signal,
          });
          clearTimeout(t);

          if (sttRes.ok) {
            const sttJson = await sttRes.json();
            transcript = String(sttJson.transcript || '').trim();
          }
        } catch {
          // Fallback to browser live caption if local STT container isn't running outside Docker
          if (captionFallback) {
            transcript = captionFallback;
            sttUsed = 'browser-speech-fallback';
          }
        }
      }

      if (!transcript && captionFallback) {
        transcript = captionFallback;
        sttUsed = 'browser-speech-fallback';
      } else if (preferCaption && captionFallback && transcript && sttUsed === 'local-whisper') {
        const customInv = store.getDashboard().inventory;
        const scoreParsed = (p) =>
          p.products.length +
          p.products.filter((x) => x.samplesGiven > 0 || x.orderQty > 0).length * 3 +
          (p.safetyAlert?.flagged ? 2 : 0) +
          (!['Local Clinic', 'Field Route', 'Local Market'].includes(p.visit?.locality) ? 1 : 0);
        if (
          scoreParsed(parseVisitTranscript(captionFallback, feedbackLang, customInv)) >=
          scoreParsed(parseVisitTranscript(transcript, feedbackLang, customInv))
        ) {
          transcript = captionFallback;
          sttUsed = 'browser-en-in-mic';
        }
      }

      if (!transcript) {
        return res.status(503).json({
          success: false,
          error: 'Could not transcribe audio (STT service unreachable and no live caption provided).',
        });
      }

      const localParsed = parseVisitTranscript(transcript, feedbackLang, store.getDashboard().inventory);
      const { enriched, engine } = await enrichWithGemini({
        transcript,
        parsedLocal: localParsed,
        apiKey: byokKey || envApiKey,
        model: process.env.GEMINI_MODEL,
      });

      const { entry, dashboard } = store.recordVisit(enriched);
      return res.json({ success: true, engine: `${engine} + ${sttUsed}`, data: entry, dashboard });
    } catch (err) {
      return next(err);
    }
  });

  app.use((err, _req, res, _next) => {
    const status = err?.code === 'LIMIT_FILE_SIZE' ? 413 : 500;
    res.status(status).json({
      success: false,
      error: err?.message || 'Internal server error',
    });
  });

  return { app, store };
}
