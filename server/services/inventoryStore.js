import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MEDICINES } from './mrParser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORE_PATH = path.join(__dirname, '..', 'data', 'store.json');

function createInitialState() {
  return {
    inventory: MEDICINES.map((m) => ({
      id: m.id,
      brand: m.brand,
      molecule: m.molecule,
      initialStock: m.initialStock,
      remaining: m.initialStock,
      lowThreshold: m.lowThreshold,
      unit: m.unit,
    })),
    visits: [],
  };
}

export function createInventoryStore({ persist = true } = {}) {
  let state = createInitialState();

  if (persist && fs.existsSync(STORE_PATH)) {
    try {
      const saved = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
      if (Array.isArray(saved.inventory) && Array.isArray(saved.visits)) {
        state = saved;
      }
    } catch {
      state = createInitialState();
    }
  }

  function save() {
    if (!persist) return;
    fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
    fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2));
  }

  function getDashboard() {
    const lowStock = state.inventory.filter((item) => item.remaining <= item.lowThreshold);
    const safetyAlerts = state.visits.filter((v) => v.safetyAlert?.flagged);
    const totalSamplesGiven = state.visits.reduce(
      (sum, v) => sum + (v.products || []).reduce((ps, p) => ps + (p.samplesGiven || 0), 0),
      0
    );
    const totalOrders = state.visits.reduce(
      (sum, v) => sum + (v.products || []).reduce((ps, p) => ps + (p.orderQty || 0), 0),
      0
    );

    return {
      inventory: state.inventory,
      visits: state.visits,
      stats: {
        totalVisits: state.visits.length,
        totalSamplesGiven,
        totalOrders,
        lowStockCount: lowStock.length,
        safetyAlertCount: safetyAlerts.length,
      },
    };
  }

  function recordVisit(parsedVisit) {
    const entry = {
      id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      ...parsedVisit,
    };

    for (const prod of entry.products || []) {
      const item = state.inventory.find((i) => i.id === prod.id);
      if (item && prod.samplesGiven > 0) {
        item.remaining = Math.max(0, item.remaining - prod.samplesGiven);
      }
    }

    state.visits.unshift(entry);
    if (state.visits.length > 50) state.visits.length = 50;
    save();
    return { entry, dashboard: getDashboard() };
  }

  function updateVisit(visitId, patch) {
    const idx = state.visits.findIndex((v) => v.id === visitId);
    if (idx === -1) return null;

    const current = state.visits[idx];
    // Reconcile bag stock if products changed via inline edit
    if (Array.isArray(patch.products)) {
      for (const oldProd of current.products || []) {
        const item = state.inventory.find((i) => i.id === oldProd.id);
        if (item && oldProd.samplesGiven > 0) {
          item.remaining = Math.min(item.initialStock, item.remaining + oldProd.samplesGiven);
        }
      }
      for (const newProd of patch.products) {
        const item = state.inventory.find((i) => i.id === newProd.id);
        if (item && newProd.samplesGiven > 0) {
          item.remaining = Math.max(0, item.remaining - Number(newProd.samplesGiven || 0));
        }
      }
    }

    let nextSafety = current.safetyAlert;
    if (patch.safetyAlert && typeof patch.safetyAlert.flagged === 'boolean') {
      if (patch.safetyAlert.flagged) {
        const triggers = Array.isArray(patch.safetyAlert.triggers)
          ? patch.safetyAlert.triggers.map((t) => String(t).trim()).filter(Boolean)
          : [];
        nextSafety = {
          flagged: true,
          severity: 'high',
          triggers: triggers.length ? triggers : ['Adverse Event Mentioned'],
          action: 'Mandatory Pharmacovigilance alert: notify QA/Medical Safety team within 24h.',
        };
      } else {
        nextSafety = {
          flagged: false,
          severity: 'none',
          triggers: [],
          action: 'No adverse event reported.',
        };
      }
    }

    const updated = {
      ...current,
      visit: patch.visit ? { ...current.visit, ...patch.visit } : current.visit,
      products: Array.isArray(patch.products) ? patch.products : current.products,
      safetyAlert: nextSafety,
      followUp: patch.followUp ? { ...current.followUp, ...patch.followUp } : current.followUp,
      whatsappMessage: typeof patch.whatsappMessage === 'string' ? patch.whatsappMessage : current.whatsappMessage,
    };
    state.visits[idx] = updated;
    save();
    return { entry: updated, dashboard: getDashboard() };
  }

  function deleteVisit(visitId) {
    const idx = state.visits.findIndex((v) => v.id === visitId);
    if (idx === -1) return null;

    const [removed] = state.visits.splice(idx, 1);
    for (const prod of removed.products || []) {
      const item = state.inventory.find((i) => i.id === prod.id);
      if (item && prod.samplesGiven > 0) {
        item.remaining = Math.min(item.initialStock, item.remaining + prod.samplesGiven);
      }
    }
    save();
    return getDashboard();
  }

  function upsertMedicine({ brand, molecule = '', stock }) {
    const cleanBrand = String(brand || '').trim().slice(0, 60);
    const cleanStock = Math.min(5000, Math.max(1, Math.round(Number(stock || 0))));
    const id = cleanBrand.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!cleanBrand || !id || !Number.isFinite(cleanStock)) return null;

    const lowThreshold = Math.max(2, Math.floor(cleanStock * 0.25));
    const existing = state.inventory.find((i) => i.id === id);
    if (existing) {
      existing.brand = cleanBrand;
      if (molecule.trim()) existing.molecule = molecule.trim().slice(0, 80);
      existing.initialStock = cleanStock;
      existing.remaining = cleanStock;
      existing.lowThreshold = lowThreshold;
    } else {
      state.inventory.unshift({
        id,
        brand: cleanBrand,
        molecule: molecule.trim().slice(0, 80) || 'Custom Medicine',
        initialStock: cleanStock,
        remaining: cleanStock,
        lowThreshold,
        unit: 'strips',
      });
    }
    save();
    return getDashboard();
  }

  function reset() {
    state = createInitialState();
    save();
    return getDashboard();
  }

  return { getDashboard, recordVisit, updateVisit, deleteVisit, upsertMedicine, reset };
}
