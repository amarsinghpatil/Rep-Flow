import { useState } from 'react';
import { ShareIcon } from './Icons.jsx';

function buildFullDayWhatsapp(visits, stats) {
  if (!visits.length) return '';
  const lines = [
    `*RepFlow Visit Report (${new Date().toLocaleDateString('en-IN')})*`,
    `Visits: ${stats.totalVisits || 0} | Samples Given: ${stats.totalSamplesGiven || 0} | Order Boxes: ${stats.totalOrders || 0} | Safety Flags: ${stats.safetyAlertCount || 0}`,
    '',
    ...visits.map((v, i) => {
      const prods = (v.products || [])
        .map((p) => {
          const parts = [];
          if (p.samplesGiven > 0) parts.push(`${p.samplesGiven} samples`);
          if (p.orderQty > 0) parts.push(`${p.orderQty} boxes order`);
          return `${p.brand}${parts.length ? ` (${parts.join(', ')})` : ''}`;
        })
        .join(', ');
      const flag = v.safetyAlert?.flagged ? ` [SAFETY FLAG: ${v.safetyAlert.triggers.join(', ')}]` : '';
      return `${i + 1}. ${v.visit?.contactName} (${v.visit?.locality}): ${prods || 'Visit logged'}${flag} | Next: ${v.followUp?.when || 'TBD'}`;
    }),
  ];
  return lines.join('\n');
}

export function VisitsPanel({ dashboard, onExportCsv }) {
  const { visits = [], stats = {} } = dashboard || {};
  const [query, setQuery] = useState('');
  const fullReportText = buildFullDayWhatsapp(visits, stats);
  const fullWaHref = `https://wa.me/?text=${encodeURIComponent(fullReportText)}`;

  const q = query.trim().toLowerCase();
  const filtered = q
    ? visits.filter(
        (v) =>
          (v.visit?.contactName || '').toLowerCase().includes(q) ||
          (v.visit?.locality || '').toLowerCase().includes(q) ||
          (v.products || []).some((p) => (p.brand || '').toLowerCase().includes(q))
      )
    : visits;

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.02rem' }}>Visit Log &amp; Doctor Memory</h2>
            <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
              Check what you gave a doctor before walking in, or export your day report.
            </p>
          </div>
          <div className="pill-row">
            {visits.length > 0 && (
              <a href={fullWaHref} target="_blank" rel="noopener noreferrer" className="btn-primary">
                <ShareIcon /> Share to WhatsApp
              </a>
            )}
            <button type="button" className="btn-secondary" onClick={onExportCsv} disabled={visits.length === 0}>
              CSV Report
            </button>
          </div>
        </div>

        <input
          type="search"
          className="input-field"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search doctor, medical store, area, or medicine..."
          aria-label="Search visits"
          style={{ marginBottom: 12 }}
        />

        {filtered.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
            {visits.length === 0 ? 'No visits logged yet. Switch to Speak to log your first visit.' : 'No matching visits found.'}
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {filtered.map((v) => (
              <div
                key={v.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: v.safetyAlert?.flagged ? 'var(--danger-bg)' : 'var(--surface-muted)',
                  border: `1px solid ${v.safetyAlert?.flagged ? 'var(--danger-border)' : 'var(--border)'}`,
                  fontSize: '0.83rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, gap: 8 }}>
                  <span>
                    {v.visit?.contactName} <span style={{ fontWeight: 400, color: 'var(--ink-muted)' }}>({v.visit?.locality})</span>
                  </span>
                  <span style={{ color: 'var(--primary)' }}>{v.followUp?.when}</span>
                </div>
                <div style={{ marginTop: 4 }}>
                  {(v.products || []).map((p) => {
                    const parts = [];
                    if (p.samplesGiven > 0) parts.push(`${p.samplesGiven} samples`);
                    if (p.orderQty > 0) parts.push(`${p.orderQty} boxes order`);
                    return `${p.brand}: ${parts.length ? parts.join(', ') : 'Detailed'}`;
                  }).join(' · ')}
                </div>
                {v.safetyAlert?.flagged && (
                  <div style={{ color: 'var(--danger)', fontWeight: 600, marginTop: 4 }}>
                    Safety Flag: {v.safetyAlert.triggers.join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function BagPanel({ dashboard, onAddMedicine, onReset }) {
  const { inventory = [], stats = {} } = dashboard || {};
  const [showAddForm, setShowAddForm] = useState(false);
  const [medBrand, setMedBrand] = useState('');
  const [medMolecule, setMedMolecule] = useState('');
  const [medStock, setMedStock] = useState('20');

  function startEditItem(item) {
    setMedBrand(item.brand || '');
    setMedMolecule(item.molecule || '');
    setMedStock(String(item.remaining ?? item.initialStock ?? 20));
    setShowAddForm(true);
  }

  async function submitMedicine(e) {
    e.preventDefault();
    if (!medBrand.trim() || !onAddMedicine) return;
    const ok = await onAddMedicine({
      brand: medBrand.trim(),
      molecule: medMolecule.trim(),
      stock: Number(medStock || 20),
    });
    if (ok) {
      setMedBrand('');
      setMedMolecule('');
      setMedStock('20');
      setShowAddForm(false);
    }
  }

  return (
    <section className="card" aria-label="Samples left in bag">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 8, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: '1.02rem' }}>Samples Left in Bag</h2>
        <div className="pill-row">
          {(stats.lowStockCount || 0) > 0 && (
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--warn)' }}>
              {stats.lowStockCount} Low
            </span>
          )}
          <button type="button" className="btn-secondary" style={{ padding: '6px 10px', minHeight: 32, fontSize: '0.78rem' }} onClick={() => setShowAddForm((v) => !v)}>
            {showAddForm ? 'Cancel' : '+ Add / Set Stock'}
          </button>
          <button type="button" className="btn-secondary" style={{ padding: '6px 10px', minHeight: 32, fontSize: '0.78rem' }} onClick={onReset}>
            Refill Bag
          </button>
        </div>
      </div>
      <p style={{ margin: '0 0 12px', fontSize: '0.78rem', color: 'var(--ink-muted)', lineHeight: 1.4 }}>
        Free sample strips in your bag for doctor visits (medical store orders do not reduce this).
      </p>

      {showAddForm && (
        <form onSubmit={submitMedicine} style={{ display: 'grid', gap: 8, marginBottom: 12, padding: 10, background: 'var(--surface-muted)', borderRadius: 8 }}>
          <input
            type="text"
            className="input-field"
            value={medBrand}
            onChange={(e) => setMedBrand(e.target.value)}
            placeholder="Medicine name (e.g. Cefixime 200 or Pan-40)"
            required
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              className="input-field"
              value={medMolecule}
              onChange={(e) => setMedMolecule(e.target.value)}
              placeholder="Composition (optional)"
            />
            <input
              type="number"
              min="1"
              max="5000"
              className="input-field"
              style={{ width: 100 }}
              value={medStock}
              onChange={(e) => setMedStock(e.target.value)}
              placeholder="Strips"
              required
            />
          </div>
          <button type="submit" className="btn-primary">
            Save to Bag
          </button>
        </form>
      )}

      <div>
        {inventory.map((item) => {
          const pct = Math.round((item.remaining / item.initialStock) * 100);
          const isLow = item.remaining <= item.lowThreshold;
          return (
            <div key={item.id} className="stock-row">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem', gap: 8 }}>
                <span style={{ fontWeight: 600 }}>{item.brand}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ color: isLow ? 'var(--warn)' : 'var(--ink-muted)', fontWeight: isLow ? 700 : 500 }}>
                    {item.remaining} / {item.initialStock} {item.unit} {isLow ? '(Low)' : ''}
                  </span>
                  <button type="button" className="link-btn" onClick={() => startEditItem(item)}>
                    Edit
                  </button>
                </div>
              </div>
              <div className="stock-bar-track">
                <div className={`stock-bar-fill ${isLow ? 'low' : ''}`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
