'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import DownloadPanel from './components/DownloadPanel';
import { useLang } from './components/LangProvider';
import {
  loadAllPresets,
  loadAllRecords,
  patchExistingRecords,
  removePresetById,
  removeRecords,
  saveDraftRecords,
  savePresets,
} from '@/lib/clientStore';
import { annotateRecords } from '@/lib/report';
import {
  createEmptyDraft,
  dmyToIso,
  EDITABLE_FIELDS,
  id13,
  isoToDMY,
  MANUAL_EXTRA_FIELDS,
  mapSourceToDraft,
  todayDMY,
} from '@/lib/schema';
import { formatLinkDomain } from '@/lib/url';

const COLS = 'licenseName juristic_id corporateName corporate_id corporateType hostName host_id sender_id senderName senderStatus corporateOffense senderOffense registerDate blockedDate cancelDate link_domain link_url createdDate lastModify ownerTaxInfo objective message'.split(' ');
const MONO_COLS = new Set(['juristic_id', 'corporate_id', 'host_id', 'sender_id', 'link_domain', 'link_url', ...MANUAL_EXTRA_FIELDS]);
const MANUAL_EXTRA_SET = new Set(MANUAL_EXTRA_FIELDS);
const INLINE_TEXT_EDIT_COLS = new Set(['ownerTaxInfo', 'objective', 'message']);

const DOC_MAPPING_GROUPS = [
  {
    id: 'sender',
    titleKey: 'docMapSender',
    file: 'Form_Sender_Name_To_NBTC.xlsx',
    className: '',
    fields: [
      { key: 'corporateName' },
      { key: 'corporate_id' },
      { key: 'hostName' },
      { key: 'host_id' },
      { key: 'senderName' },
      { key: 'link_domain' },
      { key: 'senderOffense' },
      { key: 'registerDate' },
      { key: 'blockedDate' },
      { key: 'cancelDate' },
      { key: 'createdDate' },
      { key: 'lastModify' },
    ],
  },
  {
    id: 'url',
    titleKey: 'docMapUrl',
    file: 'Form_Check_URL_To_NBTC___NCSA.xlsx',
    className: 'doc-url',
    fields: [
      { key: 'corporate_id', shared: true },
      { key: 'senderName', shared: true },
      { key: 'link_url' },
    ],
  },
  {
    id: 'legal',
    titleKey: 'docMapLegal',
    file: 'RegisterSenderNameandLink_Legal revise_2025-03-10.xlsx',
    className: 'doc-legal',
    fields: [
      { key: 'senderName', customLabel: 'Sender Name', shared: true },
      { key: 'ownerTaxInfo', customLabel: 'Name - Taxpayer Identification Number of the individual/entity owning the Sender Name', isConstDefault: true },
      { key: 'link_domain', customLabel: 'Domain Name', shared: true },
      { key: 'message', customLabel: 'Message' },
      { key: 'link_url', customLabel: 'Uniform Resource Locator (URL)', shared: true },
      { key: 'objective', customLabel: 'Objective' },
    ],
  },
];

function deriveDomainsString(urlText) {
  return formatLinkDomain(urlText);
}

function DateManualInput({
  value,
  onChange,
  list,
  placeholder,
  pickTitle,
  className = 'cell-input mono',
  style,
}) {
  const pickerRef = useRef(null);
  return (
    <span className="date-input-wrap" style={style}>
      <input
        className={className}
        list={list}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <input
        ref={pickerRef}
        type="date"
        className="date-picker-hidden"
        tabIndex={-1}
        value={dmyToIso(value)}
        onChange={(e) => {
          const formatted = isoToDMY(e.target.value);
          if (formatted) onChange(formatted);
        }}
      />
      <button
        type="button"
        className="date-picker-btn"
        title={pickTitle}
        aria-label={pickTitle}
        onClick={() => {
          if (pickerRef.current?.showPicker) pickerRef.current.showPicker();
          else pickerRef.current?.focus();
        }}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </button>
    </span>
  );
}

export default function Page() {
  const { t, fmtNum, fmtDT, trProblem, fieldLabel } = useLang();

  const [rows, setRows] = useState([]);
  const [presets, setPresets] = useState([]);
  const [showPresets, setShowPresets] = useState(false);
  const [presetField, setPresetField] = useState('corporateName');
  const [presetValue, setPresetValue] = useState('');

  // Staging / pre-save editor state
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [draftRows, setDraftRows] = useState([]);
  const [mappingDocTab, setMappingDocTab] = useState('all'); // 'all' | 'sender' | 'url' | 'legal'
  const [onlyDraftIssues, setOnlyDraftIssues] = useState(false);
  const [bulkField, setBulkField] = useState('corporateName');
  const [bulkValue, setBulkValue] = useState('');

  // Existing table edit mode for senderOffense & 5 date columns
  const [editTableMode, setEditTableMode] = useState(false);
  const [tableEdits, setTableEdits] = useState({});
  const [tableBulkField, setTableBulkField] = useState('registerDate');
  const [tableBulkValue, setTableBulkValue] = useState('');

  // Existing table filters
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [tableScope, setTableScope] = useState('all');
  const [dateFilterField, setDateFilterField] = useState('');
  const [dateFilterMode, setDateFilterMode] = useState('match');
  const [dateFilterValue, setDateFilterValue] = useState('');
  const [latestTrigger, setLatestTrigger] = useState(0);
  const fileInputRef = useRef(null);
  const draftSeqRef = useRef(1);

  const nextDraftKey = () => `draft-${draftSeqRef.current++}`;

  const loadRecords = async () => {
    const res = await loadAllRecords();
    setRows(res.rows);
  };
  const loadPresets = async () => {
    const res = await loadAllPresets();
    setPresets(res.items);
  };

  useEffect(() => {
    loadRecords();
    loadPresets();
  }, []);

  const annotated = useMemo(() => annotateRecords(rows), [rows]);

  const presetsByField = useMemo(() => {
    const grouped = Object.fromEntries(EDITABLE_FIELDS.map((f) => [f.key, []]));
    for (const item of presets) {
      if (grouped[item.field]) grouped[item.field].push(item);
    }
    return grouped;
  }, [presets]);

  const batches = useMemo(() => {
    const map = new Map();
    for (const r of annotated) {
      if (!r.imported_at) continue;
      if (!map.has(r.imported_at)) {
        map.set(r.imported_at, { imported_at: r.imported_at, count: 0, urls: 0 });
      }
      const entry = map.get(r.imported_at);
      entry.count += 1;
      entry.urls += r.links.length;
    }
    return [...map.values()].sort((a, b) => b.imported_at.localeCompare(a.imported_at));
  }, [annotated]);

  const latestBatch = batches[0] || null;
  const totalUrls = useMemo(() => annotated.reduce((sum, r) => sum + r.links.length, 0), [annotated]);

  const draftValidation = useMemo(() => {
    const existingSenders = new Set(rows.map((r) => r.senderName).filter(Boolean));
    const draftSeen = {};
    for (const r of draftRows) {
      const s = String(r.senderName || '').trim();
      if (s) draftSeen[s] = (draftSeen[s] || 0) + 1;
    }
    return draftRows.map((r) => {
      const corpName = String(r.corporateName || '').trim();
      const corpId = id13(r.corporate_id);
      const sender = String(r.senderName || '').trim();

      const missingCorpName = !corpName;
      const missingCorpId = !corpId;
      const invalidCorpId = Boolean(corpId) && !/^\d{13}$/.test(corpId);
      const missingSender = !sender;
      const dupInDraft = Boolean(sender) && draftSeen[sender] > 1;
      const dupInDb = Boolean(sender) && existingSenders.has(sender);

      const problems = [
        (missingCorpName || missingCorpId || missingSender) && 'ข้อมูลบังคับไม่ครบ',
        (missingCorpId || invalidCorpId) && 'corporate_id ไม่ใช่ 13 หลัก',
        dupInDraft && 'senderName ซ้ำในชุดนำเข้า',
        dupInDb && 'senderName ซ้ำในฐานข้อมูล',
      ].filter(Boolean);

      return {
        problems,
        hasProblem: problems.length > 0,
        flags: { missingCorpName, missingCorpId, invalidCorpId, missingSender, dupInDraft, dupInDb },
        senderPreview: corpId || sender ? `TKV-${corpId}@${sender}` : '',
      };
    });
  }, [draftRows, rows]);

  const draftProblemCount = draftValidation.filter((v) => v.hasProblem).length;
  const draftValidCount = draftRows.length - draftProblemCount;

  async function handleFileSelect(f) {
    setFile(f);
    setBusy(true);
    try {
      const body = new FormData();
      body.append('file', f);
      const d = await (await fetch('/api/import', { method: 'POST', body })).json();
      if (d.error) {
        setNotice({ type: 'danger', text: d.error });
        return;
      }
      const rawRows = Array.isArray(d.rawRows) ? d.rawRows : [];
      const mappedDrafts = rawRows.map((src, idx) => ({
        _key: nextDraftKey(),
        _srcIndex: idx,
        _domainManual: Boolean(d.mapping.link_domain && src[d.mapping.link_domain]),
        ...mapSourceToDraft(src, d.mapping),
      }));
      setPreview({ headers: d.headers, mapping: d.mapping, rawRows, sourceLabel: f.name, isManual: false });
      setDraftRows(mappedDrafts);
      setOnlyDraftIssues(false);
      setNotice(null);
    } catch (e) {
      setNotice({ type: 'danger', text: `${t('readFileFailedMsg')}: ${e.message}` });
    } finally {
      setBusy(false);
    }
  }

  function startManualEntry() {
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setPreview({ headers: [], mapping: null, rawRows: [], sourceLabel: '', isManual: true });
    setDraftRows((prev) =>
      prev.length ? prev : [{ _key: nextDraftKey(), _srcIndex: null, _domainManual: false, ...createEmptyDraft() }]
    );
    setOnlyDraftIssues(false);
    setNotice(null);
  }

  function handleMappingChange(fieldKey, headerName) {
    if (!preview) return;
    const nextMapping = { ...preview.mapping, [fieldKey]: headerName };
    setPreview({ ...preview, mapping: nextMapping });
    setDraftRows((prev) =>
      prev.map((row) => {
        if (row._srcIndex === null || !preview.rawRows[row._srcIndex]) return row;
        const fresh = mapSourceToDraft(preview.rawRows[row._srcIndex], nextMapping);
        if (fieldKey === 'link_url') {
          return {
            ...row,
            link_url: fresh.link_url,
            link_domain: row._domainManual ? row.link_domain : fresh.link_domain,
          };
        }
        if (fieldKey === 'link_domain') {
          return {
            ...row,
            link_domain: fresh.link_domain,
            _domainManual: Boolean(headerName && preview.rawRows[row._srcIndex][headerName]),
          };
        }
        return { ...row, [fieldKey]: fresh[fieldKey] };
      })
    );
  }

  function updateDraftCell(rowKey, fieldKey, value) {
    setDraftRows((prev) =>
      prev.map((row) => {
        if (row._key !== rowKey) return row;
        if (fieldKey === 'link_url') {
          const next = { ...row, link_url: value };
          if (!row._domainManual) {
            next.link_domain = deriveDomainsString(value);
          }
          return next;
        }
        if (fieldKey === 'link_domain') {
          return { ...row, link_domain: value, _domainManual: Boolean(value.trim()) };
        }
        return { ...row, [fieldKey]: value };
      })
    );
  }

  function addDraftRow(template) {
    const base = template
      ? {
        corporateName: template.corporateName,
        corporate_id: template.corporate_id,
        hostName: template.hostName,
        host_id: template.host_id,
        senderName: '',
        link_url: template.link_url,
        link_domain: template.link_domain,
        senderOffense: template.senderOffense || 'N',
        registerDate: template.registerDate || '',
        blockedDate: template.blockedDate || '',
        cancelDate: template.cancelDate || '',
        createdDate: template.createdDate || '',
        lastModify: template.lastModify || '',
        ownerTaxInfo: template.ownerTaxInfo || '',
        objective: template.objective || '',
        message: template.message || '',
      }
      : createEmptyDraft();
    setDraftRows((prev) => [...prev, { _key: nextDraftKey(), _srcIndex: null, _domainManual: false, ...base }]);
  }

  function removeDraftRow(rowKey) {
    setDraftRows((prev) => prev.filter((r) => r._key !== rowKey));
  }

  function applyBulkFill(overwriteAll) {
    const val = bulkValue.trim();
    if (!val) return;
    setDraftRows((prev) =>
      prev.map((row) => {
        const current = String(row[bulkField] || '').trim();
        if (!overwriteAll && current && current !== '"NULL"') return row;
        if (bulkField === 'link_url') {
          return {
            ...row,
            link_url: val,
            link_domain: row._domainManual && !overwriteAll ? row.link_domain : deriveDomainsString(val),
          };
        }
        if (bulkField === 'link_domain') {
          return { ...row, link_domain: val, _domainManual: true };
        }
        return { ...row, [bulkField]: val };
      })
    );
  }

  async function confirmSaveDrafts() {
    if (!draftRows.length) return;
    if (draftProblemCount > 0) {
      const ok = window.confirm(
        t('confirmSaveWithIssues', { issues: fmtNum(draftProblemCount), total: fmtNum(draftRows.length) })
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      const d = await saveDraftRecords(draftRows);
      if (d.error) {
        setNotice({ type: 'danger', text: d.error });
        return;
      }
      setPreview(null);
      setDraftRows([]);
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setLatestTrigger((n) => n + 1);
      setNotice({ type: 'ok', text: t('savedSuccessMsg', { n: fmtNum(d.saved) }) });
      if (d.rows) setRows(d.rows);
      else await loadRecords();
    } catch (e) {
      setNotice({ type: 'danger', text: `${t('saveFailedMsg')}: ${e.message}` });
    } finally {
      setBusy(false);
    }
  }

  function cancelStaging() {
    setPreview(null);
    setDraftRows([]);
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function savePresetValue(field, value) {
    const clean = String(value || '').trim();
    if (!clean) return;
    const d = await savePresets([{ field, value: clean }]);
    if (d.error) {
      setNotice({ type: 'danger', text: d.error });
      return;
    }
    setPresets(d.items || []);
    setNotice({
      type: 'ok',
      text: d.added > 0
        ? t('presetsSavedMsg', { val: clean, field })
        : t('presetsDupMsg', { val: clean, field }),
    });
  }

  async function handlePresetFormSubmit(e) {
    e.preventDefault();
    if (!presetValue.trim()) return;
    await savePresetValue(presetField, presetValue);
    setPresetValue('');
  }

  async function importPresetsFromExistingRecords() {
    const items = [];
    for (const r of annotated) {
      for (const f of EDITABLE_FIELDS) {
        const raw = f.key === 'link_domain'
          ? String(r.link_domain || '').replace(/^"|"$/g, '')
          : String(r[f.key] || '');
        const clean = raw.trim();
        if (clean && clean !== 'NULL') items.push({ field: f.key, value: clean });
      }
    }
    if (!items.length) {
      setNotice({ type: 'info', text: t('presetsNoDbData') });
      return;
    }
    const d = await savePresets(items);
    if (d.items) setPresets(d.items);
    setNotice({
      type: 'ok',
      text: d.added > 0 ? t('presetsImportedMsg', { n: fmtNum(d.added) }) : t('presetsAllExistMsg'),
    });
  }

  async function deletePreset(id) {
    const d = await removePresetById(id);
    if (d.items) setPresets(d.items);
  }

  function getEditedValue(row, field) {
    if (tableEdits[row.id] && Object.prototype.hasOwnProperty.call(tableEdits[row.id], field)) {
      return tableEdits[row.id][field];
    }
    return row[field] || '';
  }

  function setTableCellEdit(rowId, field, value) {
    setTableEdits((prev) => ({
      ...prev,
      [rowId]: { ...(prev[rowId] || {}), [field]: value },
    }));
  }

  function applyTableBulkEdit(overwriteAll) {
    const val = tableBulkValue.trim();
    if (!val) return;
    setTableEdits((prev) => {
      const next = { ...prev };
      for (const r of shown) {
        const cur = (next[r.id] && Object.prototype.hasOwnProperty.call(next[r.id], tableBulkField))
          ? next[r.id][tableBulkField]
          : (r[tableBulkField] || '');
        if (!overwriteAll && String(cur).trim()) continue;
        next[r.id] = { ...(next[r.id] || {}), [tableBulkField]: val };
      }
      return next;
    });
  }

  const pendingEditIds = Object.keys(tableEdits);

  async function saveTableEdits() {
    if (!pendingEditIds.length) {
      setEditTableMode(false);
      return;
    }
    setBusy(true);
    try {
      const updates = pendingEditIds.map((id) => ({ id: Number(id), patch: tableEdits[id] }));
      const d = await patchExistingRecords(updates);
      if (d.error) {
        setNotice({ type: 'danger', text: d.error });
        return;
      }
      setTableEdits({});
      setEditTableMode(false);
      setNotice({ type: 'ok', text: t('updatedSuccessMsg', { n: fmtNum(d.updated) }) });
      if (d.rows) setRows(d.rows);
      else await loadRecords();
    } catch (e) {
      setNotice({ type: 'danger', text: `${t('updateFailedMsg')}: ${e.message}` });
    } finally {
      setBusy(false);
    }
  }

  async function del(id) {
    const promptText = id ? t('confirmDeleteOne') : t('confirmDeleteAll');
    if (!window.confirm(promptText)) return;
    const d = await removeRecords(id);
    setNotice({ type: 'ok', text: id ? t('deletedOneMsg') : t('deletedAllMsg') });
    if (d.rows) setRows(d.rows);
    else loadRecords();
  }

  const problemCount = annotated.filter((r) => r.hasProblem).length;
  const validCount = annotated.length - problemCount;
  const corpCount = new Set(annotated.map((r) => r.corporate_id).filter(Boolean)).size;
  const readinessPct = annotated.length ? Math.round((validCount / annotated.length) * 1000) / 10 : 0;

  const shown = annotated.filter((r) => {
    if (tableScope === 'latest' && latestBatch && r.imported_at !== latestBatch.imported_at) return false;
    if (tableScope !== 'all' && tableScope !== 'latest' && r.imported_at !== tableScope) return false;
    if (statusFilter === 'valid' && r.hasProblem) return false;
    if (statusFilter === 'invalid' && !r.hasProblem) return false;
    if (dateFilterField) {
      const cellVal = String(r[dateFilterField] || '').trim();
      if (dateFilterMode === 'empty' && cellVal !== '') return false;
      if (dateFilterMode === 'filled' && cellVal === '') return false;
      if (dateFilterMode === 'match' && dateFilterValue.trim()) {
        if (!cellVal.toLowerCase().includes(dateFilterValue.trim().toLowerCase())) return false;
      }
    }
    if (q.trim()) {
      const hay = [
        r.corporateName, r.corporate_id, r.hostName, r.senderName, r.link_domain, r.link_url,
        r.senderOffense, r.registerDate, r.blockedDate, r.cancelDate, r.createdDate, r.lastModify,
        r.ownerTaxInfo, r.objective, r.message,
      ].join(' ').toLowerCase();
      if (!hay.includes(q.trim().toLowerCase())) return false;
    }
    return true;
  });

  const visibleDraftEntries = draftRows
    .map((row, idx) => ({ row, idx, v: draftValidation[idx] }))
    .filter(({ v }) => (!onlyDraftIssues ? true : v?.hasProblem));

  const isBulkDateOrExtra = MANUAL_EXTRA_SET.has(bulkField);

  return (
    <main>
      {/* Shared datalists from saved column presets */}
      {EDITABLE_FIELDS.map((f) => (
        <datalist key={f.key} id={`preset-${f.key}`}>
          {f.key === 'senderOffense' && (
            <>
              <option value="N" />
              <option value="Y" />
            </>
          )}
          {(presetsByField[f.key] || []).map((item) => (
            <option key={item.id} value={item.value} />
          ))}
        </datalist>
      ))}

      <div className="page-header">
        <div>
          <div className="page-kicker">{t('homeKicker')}</div>
          <h1>{t('homeTitle')}</h1>
          <div className="page-sub">{t('homeSub')}</div>
        </div>
        <div className="header-actions">
          <button type="button" className="secondary" onClick={() => setShowPresets((s) => !s)}>
            {showPresets ? t('hidePresets') : `${t('showPresets')} (${fmtNum(presets.length)})`}
          </button>
          <Link className="btn secondary" href="/dashboard">{t('openDashboard')}</Link>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">{t('kpiTotalSenders')}</div>
          <div className="kpi-value">{fmtNum(annotated.length)}</div>
          <div className="kpi-sub">
            {t('kpiReadiness')} {readinessPct}% · {t('kpiImportedBatches')} {fmtNum(batches.length)} {t('batchesUnit')}
          </div>
        </div>
        <div className="kpi-card gold">
          <div className="kpi-label">{t('kpiCorporates')}</div>
          <div className="kpi-value">{fmtNum(corpCount)}</div>
          <div className="kpi-sub">{t('kpiCorpSub')}</div>
        </div>
        <div className="kpi-card ok">
          <div className="kpi-label">{t('kpiValid')}</div>
          <div className="kpi-value">{fmtNum(validCount)}</div>
          <div className="kpi-sub">{t('kpiValidSub')}</div>
        </div>
        <div className={`kpi-card ${problemCount > 0 ? 'danger' : 'ok'}`}>
          <div className="kpi-label">{t('kpiIssues')}</div>
          <div className="kpi-value">{fmtNum(problemCount)}</div>
          <div className="kpi-sub">{problemCount > 0 ? t('kpiIssuesWarn') : t('kpiIssuesOk')}</div>
        </div>
      </section>

      {notice && (
        <div className={`alert ${notice.type}`} role="status" style={{ marginBottom: 16 }}>
          <span>{notice.text}</span>
          <button type="button" className="secondary sm" onClick={() => setNotice(null)}>{t('close')}</button>
        </div>
      )}

      {/* Saved Column Presets Library */}
      {showPresets && (
        <section className="box" aria-label={t('presetsTitle')}>
          <div className="section-head">
            <div>
              <h2>{t('presetsTitle')}</h2>
              <div className="muted">{t('presetsSub')}</div>
            </div>
            <button type="button" className="secondary sm" onClick={importPresetsFromExistingRecords}>
              {t('presetsImportFromDb')}
            </button>
          </div>

          <form className="preset-form" onSubmit={handlePresetFormSubmit}>
            <label>
              {t('presetsSelectCol')}
              <select value={presetField} onChange={(e) => setPresetField(e.target.value)}>
                {EDITABLE_FIELDS.map((f) => (
                  <option key={f.key} value={f.key}>{fieldLabel(f.key)}</option>
                ))}
              </select>
            </label>
            <label>
              {t('presetsValueLabel')}
              {MANUAL_EXTRA_SET.has(presetField) ? (
                <DateManualInput
                  className="filter-date-input"
                  value={presetValue}
                  onChange={setPresetValue}
                  pickTitle={t('pickDateTitle')}
                  placeholder={presetField === 'senderOffense' ? t('offensePlaceholder') : t('datePlaceholder')}
                />
              ) : (
                <input
                  placeholder={t('presetsValuePlaceholder')}
                  value={presetValue}
                  onChange={(e) => setPresetValue(e.target.value)}
                />
              )}
            </label>
            <button type="submit" disabled={!presetValue.trim()}>{t('presetsAddBtn')}</button>
            <button type="button" className="secondary" onClick={() => setShowPresets(false)}>{t('close')}</button>
          </form>

          {presets.length > 0 ? (
            <div className="preset-groups">
              {EDITABLE_FIELDS.filter((f) => (presetsByField[f.key] || []).length > 0).map((f) => (
                <div key={f.key} className="preset-group">
                  <div className="preset-group-head">
                    <span>{f.short}</span>
                    <span className="muted">{presetsByField[f.key].length} {t('valuesUnit')}</span>
                  </div>
                  <div className="preset-chips">
                    {presetsByField[f.key].map((item) => (
                      <span key={item.id} className="preset-chip" title={item.value}>
                        <span className={`preset-chip-text ${f.mono ? 'mono' : ''}`}>{item.value}</span>
                        <button
                          type="button"
                          className="chip-x"
                          aria-label={`${t('delete')} ${item.value}`}
                          onClick={() => deletePreset(item.id)}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted" style={{ marginTop: 12 }}>{t('presetsEmpty')}</p>
          )}
        </section>
      )}

      {/* 2-Step Import & Pre-Save Review/Edit Section */}
      <section className="box">
        <div className="section-head">
          <h2>{t('importSectionTitle')}</h2>
          <div className="row">
            <button type="button" className="secondary sm" disabled={busy} onClick={startManualEntry}>
              {t('manualEntryBtn')}
            </button>
            <button type="button" className="secondary sm" onClick={() => setShowPresets((s) => !s)}>
              {t('managePresets')} ({fmtNum(presets.length)})
            </button>
          </div>
        </div>

        <div className="import-grid">
          <label>
            <span><span className="step-tag">1</span>{t('step1Label')}</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files[0];
                if (f) handleFileSelect(f);
              }}
            />
          </label>

          {preview && (
            <div className="mapping-panel">
              <div className="between">
                <div>
                  <span className="step-tag">2</span>
                  <b>{t('step2Title')}</b>
                  <span className="muted" style={{ marginLeft: 8 }}>
                    {t('sourceLabel')}: <b>{preview.isManual ? t('manualEntrySource') : preview.sourceLabel}</b> · {fmtNum(draftRows.length)} {t('rowsUnit')}
                  </span>
                </div>
                <div className="row" style={{ alignItems: 'center' }}>
                  <span className="badge ok">{t('draftValidBadge')} {fmtNum(draftValidCount)}</span>
                  <span className={`badge ${draftProblemCount > 0 ? 'warn' : 'ok'}`}>
                    {t('draftNeedFixBadge')} {fmtNum(draftProblemCount)}
                  </span>
                </div>
              </div>

              {preview.mapping && (
                <div>
                  <div className="muted" style={{ marginBottom: 8 }}>{t('mappingHelp')}</div>
                  <div className="doc-map-bar" role="tablist" aria-label={t('mappingHelp')}>
                    <button
                      type="button"
                      className={`doc-map-tab ${mappingDocTab === 'all' ? 'active' : ''}`}
                      onClick={() => setMappingDocTab('all')}
                    >
                      {t('docMapAll')}
                    </button>
                    {DOC_MAPPING_GROUPS.map((grp) => (
                      <button
                        key={grp.id}
                        type="button"
                        className={`doc-map-tab ${mappingDocTab === grp.id ? 'active' : ''}`}
                        onClick={() => setMappingDocTab(grp.id)}
                      >
                        {t(grp.titleKey)}
                      </button>
                    ))}
                  </div>
                  <div className="doc-map-stack">
                    {DOC_MAPPING_GROUPS.filter((g) => mappingDocTab === 'all' || mappingDocTab === g.id).map((grp) => {
                      const mappedCount = grp.fields.filter((f) => Boolean(preview.mapping[f.key])).length;
                      return (
                        <div key={grp.id} className={`doc-map-group ${grp.className}`}>
                          <div className="doc-map-head">
                            <div>
                              <span className="doc-map-title">{t(grp.titleKey)}</span>
                              <span className="doc-map-file">{grp.file}</span>
                            </div>
                            <span className={`badge ${mappedCount > 0 ? 'info' : 'warn'}`}>
                              {t('docMappedCount', { mapped: mappedCount, total: grp.fields.length })}
                            </span>
                          </div>
                          <div className="mapping-fields">
                            {grp.fields.map((f) => (
                              <label key={`${grp.id}-${f.key}`}>
                                <span>
                                  {f.customLabel || fieldLabel(f.key)}
                                  {f.shared && <span className="field-tag">{t('docSharedTag')}</span>}
                                  {f.isConstDefault && <span className="field-tag">{t('docDefaultConstTag')}</span>}
                                </span>
                                <select
                                  value={preview.mapping[f.key] || ''}
                                  onChange={(e) => handleMappingChange(f.key, e.target.value)}
                                >
                                  <option value="">{t('unmappedOption')}</option>
                                  {preview.headers.map((h) => <option key={h}>{h}</option>)}
                                </select>
                              </label>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Bulk Fill Toolbar */}
              <div className="bulk-bar">
                <label style={{ minWidth: 230 }}>
                  {t('bulkColLabel')}
                  <select value={bulkField} onChange={(e) => { setBulkField(e.target.value); setBulkValue(''); }}>
                    {EDITABLE_FIELDS.map((f) => (
                      <option key={f.key} value={f.key}>{fieldLabel(f.key)}</option>
                    ))}
                  </select>
                </label>
                <label style={{ flex: '1 1 220px' }}>
                  {t('bulkValLabel')}
                  {isBulkDateOrExtra ? (
                    <DateManualInput
                      className="filter-date-input"
                      list={`preset-${bulkField}`}
                      pickTitle={t('pickDateTitle')}
                      placeholder={bulkField === 'senderOffense' ? t('offensePlaceholder') : t('datePlaceholder')}
                      value={bulkValue}
                      onChange={setBulkValue}
                    />
                  ) : (
                    <input
                      list={`preset-${bulkField}`}
                      placeholder={t('bulkValPlaceholder')}
                      value={bulkValue}
                      onChange={(e) => setBulkValue(e.target.value)}
                    />
                  )}
                </label>
                {isBulkDateOrExtra && (
                  <button type="button" className="secondary sm" onClick={() => setBulkValue(todayDMY())}>
                    {t('todayBtn')} ({todayDMY()})
                  </button>
                )}
                <button type="button" className="secondary sm" disabled={!bulkValue.trim()} onClick={() => applyBulkFill(false)}>
                  {t('bulkFillEmpty')}
                </button>
                <button type="button" className="secondary sm" disabled={!bulkValue.trim()} onClick={() => applyBulkFill(true)}>
                  {t('bulkFillAll')}
                </button>
                <button
                  type="button"
                  className="secondary sm"
                  disabled={!bulkValue.trim()}
                  onClick={() => savePresetValue(bulkField, bulkValue)}
                >
                  {t('bulkSavePreset')}
                </button>
              </div>

              <div className="between">
                <label className="checkbox-inline">
                  <input
                    type="checkbox"
                    checked={onlyDraftIssues}
                    onChange={(e) => setOnlyDraftIssues(e.target.checked)}
                  />
                  {t('onlyDraftIssues')} ({fmtNum(draftProblemCount)} {t('rowsUnit')})
                </label>
                <div className="row">
                  <button type="button" className="secondary sm" onClick={() => addDraftRow()}>
                    {t('addRowBtn')}
                  </button>
                </div>
              </div>

              {/* Editable Staging Table */}
              <div className="scroll" style={{ maxHeight: '48vh' }}>
                <table>
                  <thead>
                    <tr>
                      <th className="num">#</th>
                      <th>{t('colStatus')}</th>
                      <th>corporateName *</th>
                      <th>corporate_id *</th>
                      <th>hostName</th>
                      <th>host_id</th>
                      <th>senderName *</th>
                      <th>link_url</th>
                      <th>link_domain</th>
                      <th>senderOffense</th>
                      <th>registerDate ({t('datePlaceholder')})</th>
                      <th>blockedDate ({t('datePlaceholder')})</th>
                      <th>cancelDate ({t('datePlaceholder')})</th>
                      <th>createdDate ({t('datePlaceholder')})</th>
                      <th>lastModify ({t('datePlaceholder')})</th>
                      <th>{t('colAutoSenderId')}</th>
                      <th>Name - Taxpayer ID (Owner)</th>
                      <th>Objective</th>
                      <th>Message</th>
                      <th>{t('colAction')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleDraftEntries.map(({ row, idx, v }) => (
                      <tr key={row._key} className={v.hasProblem ? 'warn' : ''}>
                        <td className="num muted">{idx + 1}</td>
                        <td>
                          {v.hasProblem
                            ? <span className="badge danger">{trProblem(v.problems.join(', '))}</span>
                            : <span className="badge ok">{t('passed')}</span>}
                        </td>
                        <td>
                          <input
                            className={`cell-input wide ${v.flags.missingCorpName ? 'cell-invalid' : ''}`}
                            list="preset-corporateName"
                            placeholder="corporateName"
                            value={row.corporateName}
                            onChange={(e) => updateDraftCell(row._key, 'corporateName', e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            className={`cell-input mono ${v.flags.missingCorpId || v.flags.invalidCorpId ? 'cell-invalid' : ''}`}
                            list="preset-corporate_id"
                            placeholder="0123456789012"
                            value={row.corporate_id}
                            onChange={(e) => updateDraftCell(row._key, 'corporate_id', e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            className="cell-input wide"
                            list="preset-hostName"
                            placeholder="hostName"
                            value={row.hostName}
                            onChange={(e) => updateDraftCell(row._key, 'hostName', e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            className="cell-input mono"
                            list="preset-host_id"
                            placeholder="host_id"
                            value={row.host_id}
                            onChange={(e) => updateDraftCell(row._key, 'host_id', e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            className={`cell-input ${v.flags.missingSender || v.flags.dupInDraft || v.flags.dupInDb ? 'cell-invalid' : ''}`}
                            list="preset-senderName"
                            placeholder="senderName"
                            value={row.senderName}
                            onChange={(e) => updateDraftCell(row._key, 'senderName', e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            className="cell-input mono wide"
                            list="preset-link_url"
                            placeholder="https://..."
                            value={row.link_url}
                            onChange={(e) => updateDraftCell(row._key, 'link_url', e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            className="cell-input mono"
                            list="preset-link_domain"
                            placeholder='"a.com, b.com"'
                            value={row.link_domain}
                            onChange={(e) => updateDraftCell(row._key, 'link_domain', e.target.value)}
                          />
                        </td>
                        <td>
                          <DateManualInput
                            list="preset-senderOffense"
                            pickTitle={t('pickDateTitle')}
                            placeholder={t('offensePlaceholder')}
                            value={row.senderOffense || ''}
                            onChange={(val) => updateDraftCell(row._key, 'senderOffense', val)}
                          />
                        </td>
                        <td>
                          <DateManualInput
                            list="preset-registerDate"
                            pickTitle={t('pickDateTitle')}
                            placeholder={t('datePlaceholder')}
                            value={row.registerDate || ''}
                            onChange={(val) => updateDraftCell(row._key, 'registerDate', val)}
                          />
                        </td>
                        <td>
                          <DateManualInput
                            list="preset-blockedDate"
                            pickTitle={t('pickDateTitle')}
                            placeholder={t('datePlaceholder')}
                            value={row.blockedDate || ''}
                            onChange={(val) => updateDraftCell(row._key, 'blockedDate', val)}
                          />
                        </td>
                        <td>
                          <DateManualInput
                            list="preset-cancelDate"
                            pickTitle={t('pickDateTitle')}
                            placeholder={t('datePlaceholder')}
                            value={row.cancelDate || ''}
                            onChange={(val) => updateDraftCell(row._key, 'cancelDate', val)}
                          />
                        </td>
                        <td>
                          <DateManualInput
                            list="preset-createdDate"
                            pickTitle={t('pickDateTitle')}
                            placeholder={t('datePlaceholder')}
                            value={row.createdDate || ''}
                            onChange={(val) => updateDraftCell(row._key, 'createdDate', val)}
                          />
                        </td>
                        <td>
                          <DateManualInput
                            list="preset-lastModify"
                            pickTitle={t('pickDateTitle')}
                            placeholder={t('datePlaceholder')}
                            value={row.lastModify || ''}
                            onChange={(val) => updateDraftCell(row._key, 'lastModify', val)}
                          />
                        </td>
                        <td className="mono muted">{v.senderPreview || '-'}</td>
                        <td>
                          <input
                            className="cell-input wide"
                            list="preset-ownerTaxInfo"
                            placeholder="0125548000089"
                            value={row.ownerTaxInfo || ''}
                            onChange={(e) => updateDraftCell(row._key, 'ownerTaxInfo', e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            className="cell-input wide"
                            list="preset-objective"
                            placeholder="Objective"
                            value={row.objective || ''}
                            onChange={(e) => updateDraftCell(row._key, 'objective', e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            className="cell-input wide"
                            list="preset-message"
                            placeholder="Message"
                            value={row.message || ''}
                            onChange={(e) => updateDraftCell(row._key, 'message', e.target.value)}
                          />
                        </td>
                        <td>
                          <div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
                            <button
                              type="button"
                              className="secondary sm"
                              title={t('copyRowTitle')}
                              onClick={() => addDraftRow(row)}
                            >
                              {t('copy')}
                            </button>
                            <button
                              type="button"
                              className="del sm"
                              onClick={() => removeDraftRow(row._key)}
                            >
                              {t('delete')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!visibleDraftEntries.length && (
                      <tr>
                        <td colSpan={20} className="empty-state">
                          {draftRows.length ? t('draftAllClean') : t('draftNoRows')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="between">
                <div className="muted">{t('draftFootnote')}</div>
                <div className="row">
                  <button type="button" disabled={busy || !draftRows.length} onClick={confirmSaveDrafts}>
                    {busy ? t('saving') : `${t('confirmSaveBtn')} (${fmtNum(draftRows.length)} ${t('itemsUnit')})`}
                  </button>
                  <button type="button" className="secondary" disabled={busy} onClick={cancelStaging}>
                    {t('cancel')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Multi-Select Download / Export Options Panel */}
      <DownloadPanel
        batches={batches}
        totalRecords={annotated.length}
        totalUrls={totalUrls}
        latestTrigger={latestTrigger}
      />

      {/* Data Table & Controls */}
      <section className="box">
        <div className="section-head">
          <div>
            <h2>{t('tableTitle')}</h2>
            <div className="muted">
              {t('showingOf', { shown: fmtNum(shown.length), total: fmtNum(annotated.length) })}
            </div>
          </div>
          <div className="row">
            <button
              type="button"
              className={editTableMode ? 'btn sm' : 'secondary sm'}
              disabled={!annotated.length}
              onClick={() => {
                if (editTableMode) {
                  setEditTableMode(false);
                  setTableEdits({});
                } else {
                  setEditTableMode(true);
                }
              }}
            >
              {editTableMode ? t('editDatesClose') : t('editDatesOpen')}
            </button>
            <button type="button" className="del sm" disabled={!annotated.length} onClick={() => del()}>
              {t('deleteAllBtn')}
            </button>
          </div>
        </div>

        {/* Search & Manual Date/Column Filter Bar */}
        <div className="table-filter-bar">
          <input
            style={{ minWidth: 220, flex: '1 1 220px' }}
            placeholder={t('searchMainPlaceholder')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select aria-label={t('allBatchesOpt')} value={tableScope} onChange={(e) => setTableScope(e.target.value)}>
            <option value="all">{t('allBatchesOpt')} ({fmtNum(annotated.length)})</option>
            {latestBatch && (
              <option value="latest">{t('latestBatchOpt')} ({fmtNum(latestBatch.count)})</option>
            )}
            {batches.length > 1 && (
              <optgroup label={t('specificBatchGroup')}>
                {batches.map((b) => (
                  <option key={b.imported_at} value={b.imported_at}>
                    {fmtDT(b.imported_at)} ({fmtNum(b.count)} {t('itemsUnit')})
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <select aria-label={t('allStatusOpt')} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">{t('allStatusOpt')}</option>
            <option value="valid">{t('validOnlyOpt')} ({fmtNum(validCount)})</option>
            <option value="invalid">{t('invalidOnlyOpt')} ({fmtNum(problemCount)})</option>
          </select>

          <select
            aria-label={t('dateFilterPlaceholder')}
            value={dateFilterField}
            onChange={(e) => {
              setDateFilterField(e.target.value);
              setDateFilterValue('');
              setDateFilterMode('match');
            }}
          >
            <option value="">{t('dateFilterPlaceholder')}</option>
            {MANUAL_EXTRA_FIELDS.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>

          {dateFilterField && (
            <>
              <select
                aria-label={t('dateModeMatch')}
                value={dateFilterMode}
                onChange={(e) => setDateFilterMode(e.target.value)}
              >
                <option value="match">{t('dateModeMatch')}</option>
                <option value="filled">{t('dateModeFilled')}</option>
                <option value="empty">{t('dateModeEmpty')}</option>
              </select>
              {dateFilterMode === 'match' && (
                <DateManualInput
                  className="filter-date-input"
                  style={{ width: 175 }}
                  list={`preset-${dateFilterField}`}
                  pickTitle={t('pickDateTitle')}
                  placeholder={dateFilterField === 'senderOffense' ? t('offensePlaceholder') : t('datePlaceholder')}
                  value={dateFilterValue}
                  onChange={setDateFilterValue}
                />
              )}
              <button
                type="button"
                className="secondary sm"
                onClick={() => {
                  setDateFilterField('');
                  setDateFilterValue('');
                  setDateFilterMode('match');
                }}
              >
                {t('clearDateFilter')}
              </button>
            </>
          )}
        </div>

        {/* Inline Table Edit Toolbar for Existing Records */}
        {editTableMode && (
          <div className="table-edit-bar">
            <div className="row" style={{ flex: '1 1 560px' }}>
              <label style={{ minWidth: 195 }}>
                {t('tableBulkLabel')}
                <select value={tableBulkField} onChange={(e) => setTableBulkField(e.target.value)}>
                  {MANUAL_EXTRA_FIELDS.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </label>
              <label style={{ minWidth: 185 }}>
                {t('tableBulkDateLabel')}
                <DateManualInput
                  className="filter-date-input"
                  list={`preset-${tableBulkField}`}
                  pickTitle={t('pickDateTitle')}
                  placeholder={tableBulkField === 'senderOffense' ? t('offensePlaceholder') : t('datePlaceholder')}
                  value={tableBulkValue}
                  onChange={setTableBulkValue}
                />
              </label>
              <button type="button" className="secondary sm" onClick={() => setTableBulkValue(todayDMY())}>
                {t('todayBtn')} ({todayDMY()})
              </button>
              <button
                type="button"
                className="secondary sm"
                disabled={!tableBulkValue.trim()}
                onClick={() => applyTableBulkEdit(false)}
              >
                {t('fillEmptyCells')}
              </button>
              <button
                type="button"
                className="secondary sm"
                disabled={!tableBulkValue.trim()}
                onClick={() => applyTableBulkEdit(true)}
              >
                {t('fillAllShown')} ({fmtNum(shown.length)})
              </button>
            </div>
            <div className="row">
              <button type="button" disabled={busy || !pendingEditIds.length} onClick={saveTableEdits}>
                {busy ? t('saving') : `${t('saveTableEditsBtn')} (${fmtNum(pendingEditIds.length)} ${t('rowsUnit')})`}
              </button>
              <button
                type="button"
                className="secondary sm"
                disabled={busy}
                onClick={() => { setEditTableMode(false); setTableEdits({}); }}
              >
                {t('cancel')}
              </button>
            </div>
          </div>
        )}

        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>{t('colStatus')}</th>
                {COLS.map((c) => <th key={c}>{c}</th>)}
                <th>{t('colOperate')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className={r.hasProblem ? 'warn' : ''}>
                  <td>
                    {r.hasProblem
                      ? <span className="badge danger">{trProblem(r.problemText)}</span>
                      : <span className="badge ok">{t('passed')}</span>}
                  </td>
                  {COLS.map((c) => {
                    if (editTableMode && MANUAL_EXTRA_SET.has(c)) {
                      return (
                        <td key={c}>
                          <DateManualInput
                            list={`preset-${c}`}
                            pickTitle={t('pickDateTitle')}
                            placeholder={c === 'senderOffense' ? t('offensePlaceholder') : t('datePlaceholder')}
                            value={getEditedValue(r, c)}
                            onChange={(val) => setTableCellEdit(r.id, c, val)}
                          />
                        </td>
                      );
                    }
                    if (editTableMode && INLINE_TEXT_EDIT_COLS.has(c)) {
                      return (
                        <td key={c}>
                          <input
                            className="cell-input wide"
                            list={`preset-${c}`}
                            placeholder={c}
                            value={getEditedValue(r, c)}
                            onChange={(e) => setTableCellEdit(r.id, c, e.target.value)}
                          />
                        </td>
                      );
                    }
                    return (
                      <td key={c} className={MONO_COLS.has(c) ? 'mono' : undefined}>{r[c]}</td>
                    );
                  })}
                  <td>
                    <button type="button" className="del sm" onClick={() => del(r.id)}>{t('delete')}</button>
                  </td>
                </tr>
              ))}
              {!shown.length && (
                <tr>
                  <td colSpan={COLS.length + 2} className="empty-state">
                    {annotated.length ? t('noMatchingRows') : t('noRecordsYet')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
