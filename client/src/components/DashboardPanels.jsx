export function DashboardPanels({ dashboard, onExportCsv, onReset }) {
  const { inventory = [], visits = [], stats = {} } = dashboard || {};

  return (
    <aside style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* KPI Summary */}
      <section className="card" aria-label="Daily metrics">
        <div className="kpi-grid">
          <div className="kpi-box">
            <div className="kpi-num">{stats.totalVisits ?? 0}</div>
            <div className="kpi-label">Visits Logged</div>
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
          <button type="button" className="btn-secondary" onClick={onExportCsv} disabled={visits.length === 0}>
            Export DCR CSV
          </button>
          <button type="button" className="btn-secondary" onClick={onReset}>
            Refill Bag (Reset)
          </button>
        </div>
      </section>

      {/* Live Sample Bag Inventory */}
      <section className="card" aria-label="Free sample bag inventory">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <h2 style={{ margin: 0, fontSize: '1rem' }}>Free Sample Bag Stock</h2>
          {(stats.lowStockCount || 0) > 0 && (
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--warn)' }}>
              {stats.lowStockCount} Low Stock
            </span>
          )}
        </div>
        <p style={{ margin: '0 0 10px', fontSize: '0.78rem', color: 'var(--ink-muted)', lineHeight: 1.4 }}>
          Free sample strips in your MR bag given to doctors (auto-subtracts per visit; chemist POB orders do not deduct stock).
        </p>
        <div>
          {inventory.map((item) => {
            const pct = Math.round((item.remaining / item.initialStock) * 100);
            const isLow = item.remaining <= item.lowThreshold;
            return (
              <div key={item.id} className="stock-row">
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                  <span style={{ fontWeight: 600 }}>{item.brand}</span>
                  <span style={{ color: isLow ? 'var(--warn)' : 'var(--ink-muted)', fontWeight: isLow ? 700 : 500 }}>
                    {item.remaining} / {item.initialStock} {item.unit} {isLow ? '(Low)' : ''}
                  </span>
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
