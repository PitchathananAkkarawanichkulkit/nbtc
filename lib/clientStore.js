import { normalizeRowData, PRESET_FIELD_KEYS } from './schema.js';
import { buildReport } from './report.js';

const RECORDS_KEY = 'nbtc_records_v1';
const PRESETS_KEY = 'nbtc_presets_v1';

let detectedMode = null; // 'sqlite' | 'browser'

function readLS(key) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLS(key, arr) {
  try {
    window.localStorage.setItem(key, JSON.stringify(arr));
  } catch {
    // ignore quota errors
  }
}

function nextId(list) {
  let max = 0;
  for (const item of list) {
    const n = Number(item?.id) || 0;
    if (n > max) max = n;
  }
  return max + 1;
}

export function getStorageMode() {
  return detectedMode || 'sqlite';
}

export async function loadAllRecords() {
  try {
    const res = await fetch('/api/records', { cache: 'no-store' });
    const modeHeader = res.headers.get('x-storage-mode');
    if (modeHeader === 'browser' || !res.ok) {
      detectedMode = 'browser';
      return { mode: 'browser', rows: readLS(RECORDS_KEY) };
    }
    detectedMode = 'sqlite';
    const rows = await res.json();
    return { mode: 'sqlite', rows: Array.isArray(rows) ? rows : [] };
  } catch {
    detectedMode = 'browser';
    return { mode: 'browser', rows: readLS(RECORDS_KEY) };
  }
}

export async function saveDraftRecords(draftRows) {
  if (detectedMode === 'browser') {
    const normalized = draftRows
      .map((r) => normalizeRowData(r))
      .filter((r) => r.corporateName || r.corporate_id || r.hostName || r.host_id || r.senderName || r.link_url || r.links.length > 0 || r.message);

    if (!normalized.length) {
      return { error: 'ไม่มีข้อมูลสำหรับบันทึก กรุณากรอกอย่างน้อย 1 รายการ' };
    }
    const existing = readLS(RECORDS_KEY);
    let id = nextId(existing);
    const now = new Date().toISOString();
    const appended = normalized.map((r) => ({ id: id++, imported_at: now, ...r }));
    const merged = [...existing, ...appended];
    writeLS(RECORDS_KEY, merged);
    return { saved: appended.length, mode: 'browser', rows: merged };
  }

  const res = await fetch('/api/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rows: draftRows }),
  });
  const d = await res.json();
  if (d.error) return d;
  if (d.mode === 'browser') {
    detectedMode = 'browser';
    const existing = readLS(RECORDS_KEY);
    let id = nextId(existing);
    const now = new Date().toISOString();
    const appended = (d.rows || []).map((r) => ({ id: id++, imported_at: now, ...r }));
    const merged = [...existing, ...appended];
    writeLS(RECORDS_KEY, merged);
    return { saved: appended.length, mode: 'browser', rows: merged };
  }
  return d;
}

export async function patchExistingRecords(updates) {
  if (detectedMode === 'browser') {
    const existing = readLS(RECORDS_KEY);
    const patchMap = new Map(updates.map((u) => [Number(u.id), u.patch]));
    let updated = 0;
    const next = existing.map((r) => {
      const p = patchMap.get(Number(r.id));
      if (!p) return r;
      updated += 1;
      return { ...r, ...p };
    });
    writeLS(RECORDS_KEY, next);
    return { ok: true, updated, rows: next };
  }

  const res = await fetch('/api/records', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ updates }),
  });
  return res.json();
}

export async function removeRecords(id) {
  if (detectedMode === 'browser') {
    const existing = readLS(RECORDS_KEY);
    const next = id ? existing.filter((r) => Number(r.id) !== Number(id)) : [];
    writeLS(RECORDS_KEY, next);
    return { ok: true, rows: next };
  }
  await fetch('/api/records' + (id ? `?id=${id}` : ''), { method: 'DELETE' });
  return { ok: true };
}

export async function loadAllPresets() {
  try {
    const res = await fetch('/api/presets', { cache: 'no-store' });
    const modeHeader = res.headers.get('x-storage-mode');
    if (modeHeader === 'browser' || !res.ok) {
      detectedMode = 'browser';
      return { mode: 'browser', items: readLS(PRESETS_KEY) };
    }
    detectedMode = 'sqlite';
    const d = await res.json();
    return { mode: 'sqlite', items: Array.isArray(d.items) ? d.items : [] };
  } catch {
    detectedMode = 'browser';
    return { mode: 'browser', items: readLS(PRESETS_KEY) };
  }
}

export async function savePresets(items) {
  const cleanItems = items
    .map((x) => ({ field: String(x?.field || '').trim(), value: String(x?.value || '').trim() }))
    .filter((x) => PRESET_FIELD_KEYS.has(x.field) && x.value);

  if (!cleanItems.length) {
    return { error: 'กรุณาเลือกคอลัมน์และกรอกข้อมูลที่ต้องการบันทึก' };
  }

  if (detectedMode === 'browser') {
    const existing = readLS(PRESETS_KEY);
    const existsSet = new Set(existing.map((x) => `${x.field}\u0000${x.value}`));
    let id = nextId(existing);
    const now = new Date().toISOString();
    let added = 0;
    const next = [...existing];
    for (const item of cleanItems) {
      const k = `${item.field}\u0000${item.value}`;
      if (existsSet.has(k)) continue;
      existsSet.add(k);
      next.unshift({ id: id++, field: item.field, value: item.value, created_at: now });
      added += 1;
    }
    writeLS(PRESETS_KEY, next);
    return { added, items: next };
  }

  const res = await fetch('/api/presets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: cleanItems }),
  });
  return res.json();
}

export async function removePresetById(id) {
  if (detectedMode === 'browser') {
    const next = readLS(PRESETS_KEY).filter((x) => Number(x.id) !== Number(id));
    writeLS(PRESETS_KEY, next);
    return { ok: true, items: next };
  }
  const res = await fetch(`/api/presets?id=${id}`, { method: 'DELETE' });
  return res.json();
}

export async function loadDashboardReport(filters, queryString) {
  if (detectedMode === 'browser') {
    return { mode: 'browser', report: buildReport(readLS(RECORDS_KEY), filters) };
  }
  const url = queryString ? `/api/report?${queryString}` : '/api/report';
  const res = await fetch(url, { cache: 'no-store' });
  const modeHeader = res.headers.get('x-storage-mode');
  if (modeHeader === 'browser') {
    detectedMode = 'browser';
    return { mode: 'browser', report: buildReport(readLS(RECORDS_KEY), filters) };
  }
  if (res.ok) {
    const data = await res.json();
    if (data && data.summary) {
      detectedMode = 'sqlite';
      return { mode: 'sqlite', report: data };
    }
  }
  const rec = await loadAllRecords();
  return { mode: rec.mode, report: buildReport(rec.rows, filters) };
}

function parseFilename(disposition, fallback) {
  const match = /filename="([^"]+)"/i.exec(disposition || '');
  return match ? match[1] : fallback;
}

export async function triggerBrowserBlobDownload(res, fallbackName) {
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const j = await res.json();
      if (j?.error) detail = j.error;
    } catch {}
    throw new Error(detail);
  }
  const blob = await res.blob();
  const filename = parseFilename(res.headers.get('content-disposition'), fallbackName);
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
}

export async function downloadExportFile({ kind, scope = 'all', batches = [], filters = {}, legalTable = 'both' }) {
  const isBrowser = detectedMode === 'browser';

  if (kind === 'summary') {
    const fallback = 'NBTC_Summary_Report.xlsx';
    if (isBrowser) {
      const res = await fetch('/api/report/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rows: readLS(RECORDS_KEY),
          filters: { ...filters, scope, batches },
        }),
      });
      return triggerBrowserBlobDownload(res, fallback);
    }
    const sp = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (k === 'scope' || k === 'batch' || k === 'batches') return;
      if (v) sp.set(k, v);
    });
    if (batches.length > 0) sp.set('batches', batches.join(','));
    else if (scope === 'latest') sp.set('scope', 'latest');
    const qs = sp.toString();
    const res = await fetch(qs ? `/api/report/export?${qs}` : '/api/report/export', { cache: 'no-store' });
    return triggerBrowserBlobDownload(res, fallback);
  }

  const type = kind === 'url' ? 'url' : kind === 'legal' ? 'legal' : 'sender';
  const fallback = type === 'url'
    ? 'Form_Check_URL_To_NBTC___NCSA.xlsx'
    : type === 'legal'
      ? 'RegisterSenderNameandLink_Legal_revise_2025-03-10.xlsx'
      : 'Form_Sender_Name_To_NBTC.xlsx';

  if (isBrowser) {
    const res = await fetch('/api/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type,
        scope,
        batches,
        legalTable,
        rows: readLS(RECORDS_KEY),
      }),
    });
    return triggerBrowserBlobDownload(res, fallback);
  }

  const sp = new URLSearchParams({ type });
  if (type === 'legal') sp.set('legalTable', legalTable);
  if (batches.length > 0) sp.set('batches', batches.join(','));
  else sp.set('scope', scope);
  const res = await fetch(`/api/export?${sp.toString()}`, { cache: 'no-store' });
  return triggerBrowserBlobDownload(res, fallback);
}
