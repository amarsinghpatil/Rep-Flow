import { useEffect, useState } from 'react';
import { AlertIcon, StopIcon, VolumeIcon } from './Icons.jsx';

export function ActionCard({ entry, summaryPreview, isSpeaking, onSaveEdit, onSpeakReply, onStopSpeak }) {
  const [editing, setEditing] = useState(false);
  const [contactName, setContactName] = useState('');
  const [locality, setLocality] = useState('');
  const [followUpWhen, setFollowUpWhen] = useState('');
  const [safetyFlagged, setSafetyFlagged] = useState(false);
  const [safetyText, setSafetyText] = useState('');
  const [whatsappMessage, setWhatsappMessage] = useState('');
  const [products, setProducts] = useState([]);

  useEffect(() => {
    if (!entry) return;
    setContactName(entry.visit?.contactName || '');
    setLocality(entry.visit?.locality || '');
    setFollowUpWhen(entry.followUp?.when || '');
    setSafetyFlagged(Boolean(entry.safetyAlert?.flagged));
    setSafetyText((entry.safetyAlert?.triggers || []).join(', '));
    setWhatsappMessage(entry.whatsappMessage || '');
    setProducts(entry.products || []);
    setEditing(false);
  }, [entry]);

  if (!entry) {
    return null;
  }

  async function handleSave() {
    await onSaveEdit(entry.id, {
      visit: { contactName, locality },
      followUp: { when: followUpWhen },
      safetyAlert: {
        flagged: safetyFlagged,
        triggers: safetyText.split(',').map((s) => s.trim()).filter(Boolean),
      },
      products,
      whatsappMessage,
    });
    setEditing(false);
  }

  function handleQtyChange(idx, field, val) {
    const clean = Math.max(0, Math.min(2000, Number(val || 0)));
    setProducts((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: clean } : p)));
  }

  function copyWhatsapp() {
    navigator.clipboard?.writeText(whatsappMessage).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }

  const waHref = `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`;

  return (
    <section className="card" aria-label="Processed visit action card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div>
          <span className="saved-pill">Saved to Today&apos;s Log</span>
          <h2 style={{ margin: '4px 0 0', fontSize: '1.15rem' }}>
            {contactName} <span style={{ fontWeight: 400, color: 'var(--ink-muted)', fontSize: '0.9rem' }}>({entry.visit?.contactType} · {locality})</span>
          </h2>
        </div>
        <div className="pill-row">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => (isSpeaking ? onStopSpeak() : onSpeakReply(entry))}
          >
            {isSpeaking ? <StopIcon size={16} /> : <VolumeIcon />}
            {isSpeaking ? 'Stop' : 'Hear Summary'}
          </button>
          <button type="button" className="btn-secondary" onClick={() => setEditing((v) => !v)}>
            {editing ? 'Cancel' : 'Edit Details'}
          </button>
        </div>
      </div>

      {/* Output 3: Safety / Pharmacovigilance Alert */}
      {entry.safetyAlert?.flagged && (
        <div className="alert-box" style={{ marginTop: 12 }} role="alert">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
            <AlertIcon /> Safety / Side-Effect Red Flag: {entry.safetyAlert.triggers.join(', ')}
          </div>
          <div style={{ marginTop: 4 }}>{entry.safetyAlert.action}</div>
        </div>
      )}

      {/* Output 1 & 2: Products, Sample Bag Deduction & Orders */}
      <div style={{ marginTop: 12 }}>
        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6 }}>
          Medicines &amp; Samples
        </div>
        {products.length === 0 ? (
          <div className="warn-box">No known product matched. Tap Edit Details or mention brand (e.g. Pan-40, Dolo 650).</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {products.map((prod, idx) => (
              <div
                key={`${prod.id}-${idx}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  background: 'var(--surface-muted)',
                  borderRadius: 8,
                  fontSize: '0.88rem',
                }}
              >
                <div>
                  <strong>{prod.brand}</strong>{' '}
                  <span style={{ color: 'var(--ink-muted)', fontSize: '0.8rem' }}>({prod.molecule})</span>
                </div>
                {editing ? (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <label style={{ fontSize: '0.75rem' }}>
                      Samples
                      <input
                        type="number"
                        min="0"
                        max="200"
                        value={prod.samplesGiven}
                        onChange={(e) => handleQtyChange(idx, 'samplesGiven', e.target.value)}
                        className="input-field"
                        style={{ width: 64, padding: '4px 6px', marginLeft: 4 }}
                      />
                    </label>
                    <label style={{ fontSize: '0.75rem' }}>
                      Boxes
                      <input
                        type="number"
                        min="0"
                        max="2000"
                        value={prod.orderQty}
                        onChange={(e) => handleQtyChange(idx, 'orderQty', e.target.value)}
                        className="input-field"
                        style={{ width: 64, padding: '4px 6px', marginLeft: 4 }}
                      />
                    </label>
                  </div>
                ) : (
                  <div style={{ fontWeight: 700 }}>
                    {prod.samplesGiven > 0 && <span>-{prod.samplesGiven} samples </span>}
                    {prod.orderQty > 0 && <span style={{ color: 'var(--primary)' }}>+{prod.orderQty} boxes order</span>}
                    {prod.samplesGiven === 0 && prod.orderQty === 0 && <span>Detailed</span>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {editing && (
        <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
          <input className="input-field" value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Doctor / Chemist name" />
          <input className="input-field" value={locality} onChange={(e) => setLocality(e.target.value)} placeholder="Locality / Area" />
          <input className="input-field" value={followUpWhen} onChange={(e) => setFollowUpWhen(e.target.value)} placeholder="Next follow-up" />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={safetyFlagged}
              onChange={(e) => setSafetyFlagged(e.target.checked)}
            />
            Safety / Side-Effect Alert
          </label>
          {safetyFlagged && (
            <input
              className="input-field"
              value={safetyText}
              onChange={(e) => setSafetyText(e.target.value)}
              placeholder="Side effect (e.g. Dizziness, Acidity)"
            />
          )}
          <textarea className="input-field" rows={4} value={whatsappMessage} onChange={(e) => setWhatsappMessage(e.target.value)} />
          <button type="button" className="btn-primary" onClick={handleSave}>
            Save &amp; Reconcile Bag Stock
          </button>
        </div>
      )}

      {/* Output 4: Follow-Up & Native Summary Preview */}
      <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)', fontSize: '0.84rem' }}>
        <div>
          <strong>Next Follow-Up:</strong> {followUpWhen}{' '}
          <span style={{ color: 'var(--ink-muted)' }}>({entry.followUp?.type})</span>
        </div>
        {summaryPreview && (
          <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 8, background: 'var(--surface-muted)', fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
            <strong>Voice Summary:</strong> {summaryPreview}
          </div>
        )}
      </div>
    </section>
  );
}
