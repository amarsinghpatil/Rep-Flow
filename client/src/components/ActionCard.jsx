import { useEffect, useState } from 'react';
import { AlertIcon, ShareIcon, VolumeIcon } from './Icons.jsx';

export function ActionCard({ entry, engine, onSaveEdit, onSpeakReply }) {
  const [editing, setEditing] = useState(false);
  const [contactName, setContactName] = useState('');
  const [locality, setLocality] = useState('');
  const [followUpWhen, setFollowUpWhen] = useState('');
  const [whatsappMessage, setWhatsappMessage] = useState('');
  const [products, setProducts] = useState([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!entry) return;
    setContactName(entry.visit?.contactName || '');
    setLocality(entry.visit?.locality || '');
    setFollowUpWhen(entry.followUp?.when || '');
    setWhatsappMessage(entry.whatsappMessage || '');
    setProducts(entry.products || []);
    setEditing(false);
  }, [entry]);

  if (!entry) {
    return (
      <section className="card">
        <h2 style={{ margin: '0 0 6px', fontSize: '1.05rem' }}>2. 4-in-1 Automated Visit Output</h2>
        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-muted)' }}>
          Speak or click any Sample Audio clip to auto-generate: <strong>(1) DCR Visit Entry</strong>,{' '}
          <strong>(2) Bag Sample Math</strong>, <strong>(3) Side-Effect Red Flag</strong>, and{' '}
          <strong>(4) Next Follow-Up + WhatsApp Card</strong>.
        </p>
      </section>
    );
  }

  async function handleSave() {
    await onSaveEdit(entry.id, {
      visit: { contactName, locality },
      followUp: { when: followUpWhen },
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
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase' }}>
            2. 4-in-1 Output Ready · {engine}
          </span>
          <h2 style={{ margin: '2px 0 0', fontSize: '1.15rem' }}>
            {contactName} <span style={{ fontWeight: 400, color: 'var(--ink-muted)', fontSize: '0.9rem' }}>({entry.visit?.contactType} · {locality})</span>
          </h2>
        </div>
        <div className="pill-row">
          <button type="button" className="btn-secondary" onClick={() => onSpeakReply(entry.ttsSummary)}>
            <VolumeIcon /> Hear Summary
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
          DCR Products &amp; Sample Bag Deduction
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
          <textarea className="input-field" rows={4} value={whatsappMessage} onChange={(e) => setWhatsappMessage(e.target.value)} />
          <button type="button" className="btn-primary" onClick={handleSave}>
            Save &amp; Reconcile Bag Stock
          </button>
        </div>
      )}

      {/* Output 4: Follow-Up & 1-Tap WhatsApp Share */}
      <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
        <div style={{ fontSize: '0.84rem', marginBottom: 8 }}>
          <strong>Next Follow-Up:</strong> {followUpWhen} <span style={{ color: 'var(--ink-muted)' }}>({entry.followUp?.type})</span>
        </div>
        <div className="pill-row">
          <a href={waHref} target="_blank" rel="noopener noreferrer" className="btn-primary">
            <ShareIcon /> Send WhatsApp Update
          </a>
          <button type="button" className="btn-secondary" onClick={copyWhatsapp}>
            {copied ? 'Copied!' : 'Copy DCR Text'}
          </button>
        </div>
      </div>
    </section>
  );
}
