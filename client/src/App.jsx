import { useEffect, useState } from 'react';
import { VoiceCapture } from './components/VoiceCapture.jsx';
import { ActionCard } from './components/ActionCard.jsx';
import { DashboardPanels } from './components/DashboardPanels.jsx';
import { SafeErrorBoundary } from './components/SafeErrorBoundary.jsx';

const API_BASE = import.meta.env.VITE_API_URL || '';

const LANGUAGES = [
  { code: 'hi-IN', label: 'हिंदी / Hinglish' },
  { code: 'mr-IN', label: 'मराठी' },
  { code: 'en-IN', label: 'English (India)' },
];

export default function App() {
  const [health, setHealth] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [latestEntry, setLatestEntry] = useState(null);
  const [latestEngine, setLatestEngine] = useState('local-zero-key');
  const [feedbackLang, setFeedbackLang] = useState('hi-IN');
  const [byokKey, setByokKey] = useState('');
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function loadInitial() {
    try {
      const [hRes, dRes] = await Promise.all([
        fetch(`${API_BASE}/api/health`),
        fetch(`${API_BASE}/api/dashboard`),
      ]);
      if (hRes.ok) setHealth(await hRes.json());
      if (dRes.ok) {
        const dJson = await dRes.json();
        setDashboard(dJson.dashboard);
        if (dJson.dashboard?.visits?.length) {
          setLatestEntry(dJson.dashboard.visits[0]);
        }
      }
    } catch {
      setErrorMsg('Cannot reach backend API yet. Make sure server is running.');
    }
  }

  useEffect(() => {
    loadInitial();
  }, []);

  function speakReply(text) {
    if (!text || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = feedbackLang;
      utter.rate = 0.98;
      window.speechSynthesis.speak(utter);
    } catch {}
  }

  async function handleAudioSubmit(blob, captionFallback, isLiveMic = false) {
    setBusy(true);
    setErrorMsg('');
    try {
      const form = new FormData();
      const ext = blob.type.includes('wav') ? 'wav' : 'webm';
      form.append('audio', blob, `visit.${ext}`);
      form.append('feedbackLang', feedbackLang);
      if (captionFallback) form.append('caption', captionFallback);
      if (isLiveMic && captionFallback) form.append('preferCaption', 'true');

      const headers = {};
      if (byokKey.trim()) headers['x-gemini-key'] = byokKey.trim();

      const res = await fetch(`${API_BASE}/api/process-audio`, {
        method: 'POST',
        headers,
        body: form,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Audio processing failed');

      setLatestEntry(json.data);
      setLatestEngine(json.engine);
      setDashboard(json.dashboard);
      speakReply(json.data?.ttsSummary);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleTextSubmit(transcript) {
    setBusy(true);
    setErrorMsg('');
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (byokKey.trim()) headers['x-gemini-key'] = byokKey.trim();

      const res = await fetch(`${API_BASE}/api/process-voice`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ transcript, feedbackLang }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Voice processing failed');

      setLatestEntry(json.data);
      setLatestEngine(json.engine);
      setDashboard(json.dashboard);
      speakReply(json.data?.ttsSummary);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit(visitId, patch) {
    const res = await fetch(`${API_BASE}/api/visits/${visitId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const json = await res.json();
    if (res.ok) {
      setLatestEntry(json.entry);
      setDashboard(json.dashboard);
    }
  }

  async function handleReset() {
    const res = await fetch(`${API_BASE}/api/reset`, { method: 'POST' });
    const json = await res.json();
    if (res.ok) {
      setDashboard(json.dashboard);
      setLatestEntry(null);
    }
  }

  function handleExportCsv() {
    const visits = dashboard?.visits || [];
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
    const csv = rows.map((r) => r.map((c) => `"${String(c || '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `repflow-dcr-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const keyActive = Boolean(health?.geminiConfigured || byokKey.trim());

  return (
    <SafeErrorBoundary>
      <div className="app-shell">
        <header className="top-bar">
          <div>
            <h1 className="brand-title">RepFlow</h1>
            <p className="brand-sub">15s Hinglish Field Visit ➔ DCR + Bag Stock + Safety Flag + WhatsApp</p>
          </div>
          <div className="pill-row" role="group" aria-label="Spoken reply language">
            {LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                type="button"
                className={`pill-btn ${feedbackLang === lang.code ? 'active' : ''}`}
                onClick={() => setFeedbackLang(lang.code)}
              >
                {lang.label}
              </button>
            ))}
          </div>
        </header>

        <div className={`status-banner ${keyActive ? 'live' : ''}`}>
          <div>
            <strong>{keyActive ? 'Gemini Key Active + Local Engine' : 'GEMINI_API_KEY not set — Local Zero-Key Engine Active'}</strong>
            <span style={{ color: 'var(--ink-muted)', marginLeft: 8 }}>
              {health?.sttReachable ? '· Local Whisper STT ready' : '· Audio processed in memory only'}
            </span>
          </div>
          <button type="button" className="pill-btn" onClick={() => setShowKeyBox((v) => !v)}>
            {showKeyBox ? 'Hide Key' : 'Optional Gemini Key'}
          </button>
        </div>

        {showKeyBox && (
          <div className="card" style={{ marginBottom: 16 }}>
            <label style={{ fontSize: '0.82rem', fontWeight: 600, display: 'block', marginBottom: 6 }}>
              Optional temporary Gemini API Key (kept in browser memory only, never saved on server):
            </label>
            <input
              type="password"
              className="input-field"
              value={byokKey}
              onChange={(e) => setByokKey(e.target.value)}
              placeholder="Paste AIza... key (leave blank for 100% Zero-Key Local Mode)"
            />
          </div>
        )}

        {errorMsg && (
          <div className="alert-box" style={{ marginBottom: 16 }} role="alert">
            {errorMsg}
          </div>
        )}

        <main className="grid-main">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <VoiceCapture
              busy={busy}
              onSubmitAudio={handleAudioSubmit}
              onSubmitText={handleTextSubmit}
            />
            <ActionCard
              entry={latestEntry}
              engine={latestEngine}
              onSaveEdit={handleSaveEdit}
              onSpeakReply={speakReply}
            />
          </div>

          <DashboardPanels
            dashboard={dashboard}
            onExportCsv={handleExportCsv}
            onReset={handleReset}
          />
        </main>
      </div>
    </SafeErrorBoundary>
  );
}
