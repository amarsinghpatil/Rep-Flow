import { useEffect, useState } from 'react';
import { VoiceCapture } from './components/VoiceCapture.jsx';
import { ActionCard } from './components/ActionCard.jsx';
import { BagPanel, VisitsPanel } from './components/DashboardPanels.jsx';
import { SafeErrorBoundary } from './components/SafeErrorBoundary.jsx';

const API_BASE = import.meta.env.VITE_API_URL || '';

const LANGUAGES = [
  { code: 'hi-IN', label: 'हिंदी' },
  { code: 'mr-IN', label: 'मराठी' },
  { code: 'en-IN', label: 'English' },
];

function buildLocalTtsSummary(entry, lang) {
  if (!entry) return '';
  const name = entry.visit?.contactName || 'Visit';
  const samples = (entry.products || []).reduce((s, p) => s + (p.samplesGiven || 0), 0);
  const orders = (entry.products || []).reduce((s, p) => s + (p.orderQty || 0), 0);
  const flagged = Boolean(entry.safetyAlert?.flagged);
  const next = entry.followUp?.when || 'next visit';

  if (lang.startsWith('mr')) {
    return `${name} यांची नोंद झाली. ${samples} सॅम्पल वजा केले${orders > 0 ? `, ${orders} बॉक्स ऑर्डर जोडले` : ''}${flagged ? '. सावधान: साइड इफेक्ट अलर्ट नोंदवला आहे' : ''}. पुढील भेट: ${next}.`;
  }
  if (lang.startsWith('hi')) {
    return `${name} ki visit save ho gayi. ${samples} sample bag se kam hue${orders > 0 ? `, ${orders} box order add hua` : ''}${flagged ? '. Alert: side effect report flag ho gaya hai' : ''}. Agla follow up: ${next}.`;
  }
  return `Logged ${name}. Deducted ${samples} samples${orders > 0 ? `, booked ${orders} order boxes` : ''}${flagged ? '. Safety alert flagged' : ''}. Next follow-up: ${next}.`;
}

export default function App() {
  const [health, setHealth] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [latestEntry, setLatestEntry] = useState(null);
  const [latestEngine, setLatestEngine] = useState('local-zero-key');
  const [activeTab, setActiveTab] = useState('record');
  const [feedbackLang, setFeedbackLang] = useState('hi-IN');
  const [busy, setBusy] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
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
      }
    } catch {
      setErrorMsg('Cannot reach backend API yet. Make sure server is running.');
    }
  }

  useEffect(() => {
    loadInitial();
  }, []);

  function stopSpeaking() {
    window.speechSynthesis?.cancel();
    setIsSpeaking(false);
  }

  function speakReply(entryOrText) {
    const text =
      typeof entryOrText === 'string'
        ? entryOrText
        : buildLocalTtsSummary(entryOrText, feedbackLang);
    if (!text || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = feedbackLang;
      utter.rate = 0.96;
      const voices = window.speechSynthesis.getVoices() || [];
      const langPrefix = feedbackLang.split('-')[0].toLowerCase();
      const preferred =
        voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix) && /natural|google|neerja|swara|heera/i.test(v.name)) ||
        voices.find((v) => v.lang.toLowerCase() === feedbackLang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) ||
        (langPrefix === 'mr' ? voices.find((v) => v.lang.toLowerCase().startsWith('hi')) : null) ||
        voices.find((v) => v.lang.toLowerCase() === 'en-in');
      if (preferred) {
        utter.voice = preferred;
        utter.lang = preferred.lang;
      }
      utter.onend = () => setIsSpeaking(false);
      utter.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      window.speechSynthesis.speak(utter);
    } catch {
      setIsSpeaking(false);
    }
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

      const res = await fetch(`${API_BASE}/api/process-audio`, {
        method: 'POST',
        body: form,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Audio processing failed');

      setLatestEntry(json.data);
      setLatestEngine(json.engine);
      setDashboard(json.dashboard);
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
      const res = await fetch(`${API_BASE}/api/process-voice`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript, feedbackLang }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Voice processing failed');

      setLatestEntry(json.data);
      setLatestEngine(json.engine);
      setDashboard(json.dashboard);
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
      if (latestEntry?.id === visitId) setLatestEntry(json.entry);
      setDashboard(json.dashboard);
    }
  }

  async function handleDeleteVisit(visitId) {
    const res = await fetch(`${API_BASE}/api/visits/${visitId}`, { method: 'DELETE' });
    const json = await res.json();
    if (res.ok) {
      if (latestEntry?.id === visitId) setLatestEntry(null);
      setDashboard(json.dashboard);
    }
  }

  async function handleAddMedicine({ brand, molecule, stock }) {
    const res = await fetch(`${API_BASE}/api/inventory`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand, molecule, stock }),
    });
    const json = await res.json();
    if (res.ok) {
      setDashboard(json.dashboard);
      return true;
    }
    setErrorMsg(json.error || 'Could not update bag stock');
    return false;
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
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `repflow-dcr-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <SafeErrorBoundary>
      <div className="app-shell">
        <header className="top-bar">
          <div>
            <h1 className="brand-title">RepFlow</h1>
            <p className="brand-sub">Voice log for field reps — speak a visit, get 4 outputs instantly</p>
          </div>
          <div className="pill-row" role="group" aria-label="Reply Voice language">
            <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)', fontWeight: 600 }}>Reply Voice:</span>
            {LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                type="button"
                className={`pill-btn ${feedbackLang === lang.code ? 'active' : ''}`}
                style={{ minHeight: 30, padding: '4px 10px', fontSize: '0.78rem' }}
                onClick={() => setFeedbackLang(lang.code)}
              >
                {lang.label}
              </button>
            ))}
          </div>
        </header>

        {errorMsg && (
          <div className="alert-box" style={{ marginBottom: 16 }} role="alert">
            {errorMsg}
          </div>
        )}

        <div className="kpi-strip" aria-label="Today's live numbers">
          <div className="kpi-chip">
            <strong>{dashboard?.stats?.totalVisits ?? 0}</strong>
            <span>Visits</span>
          </div>
          <div className="kpi-chip">
            <strong>{dashboard?.stats?.totalSamplesGiven ?? 0}</strong>
            <span>Samples</span>
          </div>
          <div className="kpi-chip">
            <strong>{dashboard?.stats?.totalOrders ?? 0}</strong>
            <span>Orders</span>
          </div>
          <div className="kpi-chip" style={{ color: (dashboard?.stats?.safetyAlertCount || 0) > 0 ? 'var(--danger)' : 'inherit' }}>
            <strong>{dashboard?.stats?.safetyAlertCount ?? 0}</strong>
            <span>Alerts</span>
          </div>
        </div>

        <nav className="tab-bar" role="tablist" aria-label="App sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'record'}
            className={`tab-btn ${activeTab === 'record' ? 'active' : ''}`}
            onClick={() => setActiveTab('record')}
          >
            Speak
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'visits'}
            className={`tab-btn ${activeTab === 'visits' ? 'active' : ''}`}
            onClick={() => setActiveTab('visits')}
          >
            Visits ({dashboard?.visits?.length || 0})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'bag'}
            className={`tab-btn ${activeTab === 'bag' ? 'active' : ''}`}
            onClick={() => setActiveTab('bag')}
          >
            Bag ({dashboard?.stats?.lowStockCount ? `${dashboard.stats.lowStockCount} Low` : dashboard?.inventory?.length || 0})
          </button>
        </nav>

        <main className="single-col">
          {activeTab === 'record' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <VoiceCapture
                busy={busy}
                onSubmitAudio={handleAudioSubmit}
                onSubmitText={handleTextSubmit}
              />
              <ActionCard
                entry={latestEntry}
                summaryPreview={buildLocalTtsSummary(latestEntry, feedbackLang)}
                isSpeaking={isSpeaking}
                onSaveEdit={handleSaveEdit}
                onSpeakReply={speakReply}
                onStopSpeak={stopSpeaking}
              />
            </div>
          )}
          {activeTab === 'visits' && (
            <VisitsPanel dashboard={dashboard} onSaveEdit={handleSaveEdit} onDeleteVisit={handleDeleteVisit} />
          )}
          {activeTab === 'bag' && (
            <BagPanel dashboard={dashboard} onAddMedicine={handleAddMedicine} onReset={handleReset} />
          )}
        </main>
      </div>
    </SafeErrorBoundary>
  );
}
