import { useState } from 'react';
import { ShareIcon } from './Icons.jsx';

function buildFullDayWhatsapp(visits, stats) {
  if (!visits.length) return '';
  const lines = [
    `*RepFlow End-of-Day Report (${new Date().toLocaleDateString('en-IN')})*`,
    `Visits: ${stats.totalVisits || 0} | Free Samples Given: ${stats.totalSamplesGiven || 0} | Order Boxes: ${stats.totalOrders || 0} | Safety Flags: ${stats.safetyAlertCount || 0}`,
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

export function DashboardPanels({ dashboard, onAddMedicine, onExportCsv, onReset }) {
  const { inventory = [], visits = [], stats = {} } = dashboard || {};
  const [showAddForm, setShowAddForm] = useState(false);
  const [medBrand, setMedBrand] = useState('');
  const [medMolecule, setMedMolecule] = useState('');
  const [medStock, setMedStock] = useState('20');
  const fullReportText = buildFullDayWhatsapp(visits, stats);
  const fullWaHref = `https://wa.me/?text=${encodeURIComponent(fullReportText)}`;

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
    <aside style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* End-of-Day Summary & Reporting Actions */}
      <section className="card" aria-label="End of day summary">
        <h2 style={{ margin: '0 0 4px', fontSize: '1.05rem' }}>End-of-Day / Period Report</h2>
        <p style={{ margin: '0 0 12px', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
          Review all visits you spoke today, then download or share whenever you&apos;re ready.
        </p>

        <div className="kpi-grid">
          <div className="kpi-box">
            <div className="kpi-num">{stats.totalVisits ?? 0}</div>
            <div className="kpi-label">Visits</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-num">{stats.totalSamplesGiven ?? 0}</div>
            <div className="kpi-label">Samples Given</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-num">{stats.totalOrders ?? 0}</div>
            <div className="kpi-label">Order Boxes</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-num" style={{ color: (stats.safetyAlertCount || 0) > 0 ? 'var(--danger)' : 'inherit' }}>
              {stats.safetyAlertCount ?? 0}
            </div>
            <div className="kpi-label">Safety Flags</div>
          </div>
        </div>

        <div className="pill-row">
          {visits.length > 0 && (
            <a href={fullWaHref} target="_blank" rel="noopener noreferrer" className="btn-primary">
              <ShareIcon /> Share Day Summary
            </a>
          )}
          <button type="button" className="btn-secondary" onClick={onExportCsv} disabled={visits.length === 0}>
            Download CSV Report
          </button>
          <button type="button" className="btn-secondary" onClick={onReset}>
            Refill Bag (New Day)
          </button>
        </div>
      </section>

      {/* Live Sample Bag Inventory */}
      <section className="card" aria-label="Samples left in bag">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: '1rem' }}>Samples Left in Bag</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {(stats.lowStockCount || 0) > 0 && (
              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--warn)' }}>
                {stats.lowStockCount} Low
              </span>
            )}
            <button type="button" className="link-btn" onClick={() => setShowAddForm((v) => !v)}>
              {showAddForm ? 'Cancel' : '+ Add / Set Stock'}
            </button>
          </div>
        </div>
        <p style={{ margin: '0 0 10px', fontSize: '0.78rem', color: 'var(--ink-muted)', lineHeight: 1.4 }}>
          Free sample strips left in your bag after doctor visits (medical store orders do not reduce this).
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

      {/* Recent Visit Log */}
      <section className="card" aria-label="Recent visits">
        <h2 style={{ margin: '0 0 8px', fontSize: '1rem' }}>Today&apos;s Visit Log ({visits.length})</h2>
        {visits.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
            No visits logged yet. Speak a visit or click a Sample clip.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {visits.slice(0, 6).map((v) => (
              <div
                key={v.id}
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: v.safetyAlert?.flagged ? 'var(--danger-bg)' : 'var(--surface-muted)',
                  border: `1px solid ${v.safetyAlert?.flagged ? 'var(--danger-border)' : 'var(--border)'}`,
                  fontSize: '0.82rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                  <span>{v.visit?.contactName} ({v.visit?.locality})</span>
                  <span>{v.followUp?.when}</span>
                </div>
                <div style={{ color: 'var(--ink-muted)', marginTop: 2 }}>{v.transcript}</div>
              </div>
            ))}
          </div>
        )}
      </section>
    </aside>
  );
}
