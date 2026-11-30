import { useState } from 'react';
import { ShareIcon } from './Icons.jsx';

function buildDistributorWhatsapp(visits) {
  const orderVisits = visits.filter((v) => (v.products || []).some((p) => p.orderQty > 0));
  if (!orderVisits.length) return '';
  const totalBoxes = orderVisits.reduce(
    (sum, v) => sum + (v.products || []).reduce((ps, p) => ps + (p.orderQty || 0), 0),
    0
  );
  const lines = [
    `*RepFlow Distributor Order (${new Date().toLocaleDateString('en-IN')})*`,
    `Stores: ${orderVisits.length} | Total Boxes: ${totalBoxes}`,
    '',
    ...orderVisits.map((v, i) => {
      const orderProds = (v.products || [])
        .filter((p) => p.orderQty > 0)
        .map((p) => `${p.brand}: ${p.orderQty} boxes`)
        .join(', ');
      return `${i + 1}. ${v.visit?.contactName} (${v.visit?.locality}) -> ${orderProds}`;
    }),
  ];
  return lines.join('\n');
}

export function VisitsPanel({ dashboard, onSaveEdit, onDeleteVisit }) {
  const { visits = [] } = dashboard || {};
  const [query, setQuery] = useState('');
  const [showTable, setShowTable] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editContact, setEditContact] = useState('');
  const [editArea, setEditArea] = useState('');
  const [editFollowUp, setEditFollowUp] = useState('');
  const [editSafetyFlagged, setEditSafetyFlagged] = useState(false);
  const [editSafetyText, setEditSafetyText] = useState('');
  const [editProducts, setEditProducts] = useState([]);
  const orderText = buildDistributorWhatsapp(visits);
  const fullWaHref = `https://wa.me/?text=${encodeURIComponent(orderText)}`;
  const csvHref = `${import.meta.env.VITE_API_URL || ''}/api/export-csv`;

  function startEditVisit(v) {
    setEditingId(v.id);
    setEditContact(v.visit?.contactName || '');
    setEditArea(v.visit?.locality || '');
    setEditFollowUp(v.followUp?.when || '');
    setEditSafetyFlagged(Boolean(v.safetyAlert?.flagged));
    setEditSafetyText((v.safetyAlert?.triggers || []).join(', '));
    setEditProducts((v.products || []).map((p) => ({ ...p })));
  }

  async function saveVisitEdit(id) {
    if (!onSaveEdit) return;
    await onSaveEdit(id, {
      visit: { contactName: editContact, locality: editArea },
      followUp: { when: editFollowUp },
      safetyAlert: {
        flagged: editSafetyFlagged,
        triggers: editSafetyText.split(',').map((s) => s.trim()).filter(Boolean),
      },
      products: editProducts,
    });
    setEditingId(null);
  }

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
            {orderText && (
              <a href={fullWaHref} target="_blank" rel="noopener noreferrer" className="btn-primary">
                <ShareIcon /> Share Orders to WhatsApp
              </a>
            )}
            {visits.length > 0 && (
              <>
                <button type="button" className="btn-secondary" onClick={() => setShowTable((v) => !v)}>
                  {showTable ? 'Hide Sheet' : 'View Sheet'}
                </button>
                <a href={csvHref} download className="btn-secondary">
                  Download CSV
                </a>
              </>
            )}
          </div>
        </div>

        {showTable && visits.length > 0 && (
          <div style={{ overflowX: 'auto', marginBottom: 12, border: '1px solid var(--border)', borderRadius: 8 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', textAlign: 'left' }}>
              <thead style={{ background: 'var(--surface-muted)' }}>
                <tr>
                  <th style={{ padding: '6px 8px' }}>Contact</th>
                  <th style={{ padding: '6px 8px' }}>Type</th>
                  <th style={{ padding: '6px 8px' }}>Area</th>
                  <th style={{ padding: '6px 8px' }}>Medicines</th>
                  <th style={{ padding: '6px 8px' }}>Safety</th>
                  <th style={{ padding: '6px 8px' }}>Follow-Up</th>
                </tr>
              </thead>
              <tbody>
                {visits.map((v) => (
                  <tr key={v.id} style={{ borderTop: '1px solid var(--border)' }}>
                    <td style={{ padding: '6px 8px', fontWeight: 600 }}>{v.visit?.contactName}</td>
                    <td style={{ padding: '6px 8px' }}>{v.visit?.contactType}</td>
                    <td style={{ padding: '6px 8px' }}>{v.visit?.locality}</td>
                    <td style={{ padding: '6px 8px' }}>
                      {(v.products || []).map((p) => `${p.brand} (${p.samplesGiven}s/${p.orderQty}b)`).join(', ')}
                    </td>
                    <td style={{ padding: '6px 8px', color: v.safetyAlert?.flagged ? 'var(--danger)' : 'inherit' }}>
                      {v.safetyAlert?.flagged ? v.safetyAlert.triggers.join(', ') : 'None'}
                    </td>
                    <td style={{ padding: '6px 8px' }}>{v.followUp?.when}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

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
                {editingId === v.id ? (
                  <div style={{ display: 'grid', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input className="input-field" value={editContact} onChange={(e) => setEditContact(e.target.value)} placeholder="Doctor / Store" />
                      <input className="input-field" value={editArea} onChange={(e) => setEditArea(e.target.value)} placeholder="Area" />
                    </div>
                    {editProducts.map((p, idx) => (
                      <div key={`${p.id}-${idx}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <strong>{p.brand}</strong>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <label style={{ fontSize: '0.75rem' }}>
                            Samples{' '}
                            <input
                              type="number"
                              min="0"
                              max="200"
                              className="input-field"
                              style={{ width: 58, padding: '4px 6px' }}
                              value={p.samplesGiven}
                              onChange={(e) =>
                                setEditProducts((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, samplesGiven: Number(e.target.value || 0) } : x))
                                )
                              }
                            />
                          </label>
                          <label style={{ fontSize: '0.75rem' }}>
                            Boxes{' '}
                            <input
                              type="number"
                              min="0"
                              max="2000"
                              className="input-field"
                              style={{ width: 58, padding: '4px 6px' }}
                              value={p.orderQty}
                              onChange={(e) =>
                                setEditProducts((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, orderQty: Number(e.target.value || 0) } : x))
                                )
                              }
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                    <input className="input-field" value={editFollowUp} onChange={(e) => setEditFollowUp(e.target.value)} placeholder="Follow-up" />
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={editSafetyFlagged}
                        onChange={(e) => setEditSafetyFlagged(e.target.checked)}
                      />
                      Safety / Side-Effect Alert
                    </label>
                    {editSafetyFlagged && (
                      <input
                        className="input-field"
                        value={editSafetyText}
                        onChange={(e) => setEditSafetyText(e.target.value)}
                        placeholder="Side effect (e.g. Dizziness, Acidity)"
                      />
                    )}
                    <div className="pill-row">
                      <button type="button" className="btn-primary" style={{ padding: '6px 12px', minHeight: 34 }} onClick={() => saveVisitEdit(v.id)}>
                        Save
                      </button>
                      <button type="button" className="btn-secondary" style={{ padding: '6px 12px', minHeight: 34 }} onClick={() => setEditingId(null)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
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
                    <div style={{ display: 'flex', gap: 12, marginTop: 6 }}>
                      <button type="button" className="link-btn" onClick={() => startEditVisit(v)}>
                        Edit
                      </button>
                      <button type="button" className="link-btn" style={{ color: 'var(--danger)' }} onClick={() => onDeleteVisit?.(v.id)}>
                        Delete
                      </button>
                    </div>
                  </>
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
