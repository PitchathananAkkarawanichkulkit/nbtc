'use client';
import { useEffect, useMemo, useState } from 'react';
import { useLang } from './LangProvider';
import { downloadExportFile } from '@/lib/clientStore';

export default function DownloadPanel({
  batches = [],
  totalRecords = 0,
  totalUrls = 0,
  latestTrigger = 0,
  defaultFiles = { sender: true, url: true, legal: false, summary: false },
  extraFilters = {},
}) {
  const { t, fmtNum, fmtDT } = useLang();
  const [selectedBatches, setSelectedBatches] = useState([]);
  const [selectedFiles, setSelectedFiles] = useState(defaultFiles);
  const [legalTable, setLegalTable] = useState('both');
  const [downloading, setDownloading] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState('');

  const batchKeys = useMemo(() => batches.map((b) => b.imported_at), [batches]);

  useEffect(() => {
    setSelectedBatches((prev) => {
      const valid = prev.filter((k) => batchKeys.includes(k));
      if (valid.length > 0) return valid;
      return batchKeys;
    });
  }, [batchKeys]);

  useEffect(() => {
    if (latestTrigger > 0 && batchKeys[0]) {
      setSelectedBatches([batchKeys[0]]);
    }
  }, [latestTrigger, batchKeys]);

  const allSelected = batchKeys.length > 0 && selectedBatches.length === batchKeys.length;
  const isLatestOnly = batchKeys.length > 0 && selectedBatches.length === 1 && selectedBatches[0] === batchKeys[0];

  function toggleBatch(key) {
    setDownloadMsg('');
    setSelectedBatches((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    );
  }

  function toggleFile(fileKey) {
    setDownloadMsg('');
    setSelectedFiles((prev) => ({ ...prev, [fileKey]: !prev[fileKey] }));
  }

  const stats = useMemo(() => {
    if (allSelected) {
      return { count: totalRecords, urls: totalUrls };
    }
    const chosenSet = new Set(selectedBatches);
    let count = 0;
    let urls = 0;
    for (const b of batches) {
      if (chosenSet.has(b.imported_at)) {
        count += b.count || 0;
        urls += b.urls || 0;
      }
    }
    return { count, urls };
  }, [allSelected, selectedBatches, batches, totalRecords, totalUrls]);

  const exportJobs = useMemo(() => {
    const scope = allSelected ? 'all' : isLatestOnly ? 'latest' : 'all';
    const batchArg = !allSelected && !isLatestOnly ? selectedBatches : [];
    const jobs = [];
    if (selectedFiles.sender && stats.count > 0) {
      jobs.push({ kind: 'sender', scope, batches: batchArg });
    }
    if (selectedFiles.url && stats.urls > 0) {
      jobs.push({ kind: 'url', scope, batches: batchArg });
    }
    if (selectedFiles.legal && stats.count > 0) {
      jobs.push({ kind: 'legal', scope, batches: batchArg, legalTable });
    }
    if (selectedFiles.summary && stats.count > 0) {
      jobs.push({ kind: 'summary', scope, batches: batchArg, filters: extraFilters });
    }
    return jobs;
  }, [selectedFiles, stats.count, stats.urls, allSelected, isLatestOnly, selectedBatches, legalTable, extraFilters]);

  async function handleDownloadSelected() {
    if (!exportJobs.length || !selectedBatches.length) return;
    setDownloading(true);
    setDownloadMsg('');
    try {
      for (let i = 0; i < exportJobs.length; i += 1) {
        await downloadExportFile(exportJobs[i]);
        if (i < exportJobs.length - 1) {
          await new Promise((r) => setTimeout(r, 300));
        }
      }
      setDownloadMsg(t('dlDoneMsg', { n: exportJobs.length }));
    } catch (e) {
      setDownloadMsg(`${t('dlFailMsg')}: ${e.message}`);
    } finally {
      setDownloading(false);
    }
  }

  const scopeBadgeText = !selectedBatches.length
    ? t('dlNoBatchSelected')
    : allSelected
      ? t('dlAllBatchesBadge', { n: fmtNum(batches.length) })
      : isLatestOnly
        ? t('dlLatestBadge')
        : t('dlCustomBatchesBadge', { n: fmtNum(selectedBatches.length) });

  return (
    <section className="box no-print" aria-label={t('dlTitle')}>
      <div className="section-head">
        <h2>{t('dlTitle')}</h2>
        <span className="badge info">{scopeBadgeText}</span>
      </div>

      {/* Step 1: Select 1 or more import batches */}
      <div className="download-group">
        <div className="download-subhead">
          <span className="download-subhead-title">{t('dlStep1')}</span>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="secondary sm"
              disabled={!batches.length || allSelected}
              onClick={() => { setDownloadMsg(''); setSelectedBatches(batchKeys); }}
            >
              {t('dlSelectAll')} ({fmtNum(batches.length)})
            </button>
            <button
              type="button"
              className="secondary sm"
              disabled={!batches.length || isLatestOnly}
              onClick={() => { setDownloadMsg(''); if (batchKeys[0]) setSelectedBatches([batchKeys[0]]); }}
            >
              {t('dlLatestOnly')}
            </button>
            <button
              type="button"
              className="secondary sm"
              disabled={!selectedBatches.length}
              onClick={() => { setDownloadMsg(''); setSelectedBatches([]); }}
            >
              {t('dlClear')}
            </button>
          </div>
        </div>

        {batches.length > 0 ? (
          <div className="scope-grid batch-scroll">
            {batches.map((b, idx) => {
              const checked = selectedBatches.includes(b.imported_at);
              return (
                <label key={b.imported_at} className={`scope-option ${checked ? 'selected' : ''}`}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleBatch(b.imported_at)}
                  />
                  <span className="scope-body">
                    <span className="scope-title">
                      {idx === 0 && <span className="badge info" style={{ marginRight: 6 }}>{t('dlLatestTag')}</span>}
                      {fmtDT(b.imported_at)}
                    </span>
                    <span className="scope-meta">
                      {fmtNum(b.count)} {t('itemsUnit')} · {fmtNum(b.urls || 0)} URL
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        ) : (
          <p className="muted">{t('dlNoImports')}</p>
        )}
      </div>

      {/* Step 2: Select 1 or more export file types */}
      <div className="download-group">
        <div className="download-subhead">
          <span className="download-subhead-title">{t('dlStep2')}</span>
        </div>
        <div className="scope-grid">
          <label className={`scope-option ${selectedFiles.sender ? 'selected' : ''}`}>
            <input
              type="checkbox"
              checked={Boolean(selectedFiles.sender)}
              onChange={() => toggleFile('sender')}
            />
            <span className="scope-body">
              <span className="scope-title">{t('dlFileSender')}</span>
              <span className="scope-meta">
                Form_Sender_Name_To_NBTC.xlsx · {fmtNum(stats.count)} {t('rowsUnit')}
              </span>
            </span>
          </label>

          <label className={`scope-option ${selectedFiles.url ? 'selected' : ''}`}>
            <input
              type="checkbox"
              checked={Boolean(selectedFiles.url)}
              onChange={() => toggleFile('url')}
            />
            <span className="scope-body">
              <span className="scope-title">{t('dlFileUrl')}</span>
              <span className="scope-meta">
                Form_Check_URL_To_NBTC___NCSA.xlsx · {fmtNum(stats.urls)} URL
              </span>
            </span>
          </label>

          <div className={`scope-option ${selectedFiles.legal ? 'selected' : ''}`} onClick={() => toggleFile('legal')}>
            <input
              type="checkbox"
              checked={Boolean(selectedFiles.legal)}
              onChange={() => toggleFile('legal')}
              onClick={(e) => e.stopPropagation()}
            />
            <span className="scope-body">
              <span className="scope-title">{t('dlFileLegal')}</span>
              <span className="scope-meta">
                RegisterSenderNameandLink_Legal.xlsx · {fmtNum(stats.count)} {t('rowsUnit')}
              </span>
              <select
                aria-label={t('dlLegalTableLabel')}
                style={{ marginTop: 6, width: '100%', padding: '4px 8px', fontSize: 12.5 }}
                value={legalTable}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => {
                  setLegalTable(e.target.value);
                  if (!selectedFiles.legal) setSelectedFiles((p) => ({ ...p, legal: true }));
                }}
              >
                <option value="both">{t('dlLegalTableBoth')}</option>
                <option value="table1">{t('dlLegalTable1')}</option>
                <option value="table2">{t('dlLegalTable2')}</option>
                <option value="auto">{t('dlLegalTableAuto')}</option>
              </select>
            </span>
          </div>

          <label className={`scope-option ${selectedFiles.summary ? 'selected' : ''}`}>
            <input
              type="checkbox"
              checked={Boolean(selectedFiles.summary)}
              onChange={() => toggleFile('summary')}
            />
            <span className="scope-body">
              <span className="scope-title">{t('dlFileSummary')}</span>
              <span className="scope-meta">{t('dlFileSummaryMeta')}</span>
            </span>
          </label>
        </div>
      </div>

      <div className="export-footer">
        <div className="muted">
          {t('dlSelectedSummary')}: <b>{fmtNum(selectedBatches.length)}</b> {t('batchesUnit')} · <b>{fmtNum(stats.count)}</b> {t('itemsUnit')} · <b>{fmtNum(stats.urls)}</b> URL
          {downloadMsg && <span style={{ marginLeft: 10, color: '#145c3c', fontWeight: 600 }}>{downloadMsg}</span>}
        </div>
        <div className="row">
          <button
            type="button"
            disabled={downloading || !selectedBatches.length || !exportJobs.length}
            onClick={handleDownloadSelected}
          >
            {downloading
              ? t('dlDownloading')
              : `${t('dlButton')} (${fmtNum(exportJobs.length)} ${t('filesUnit')})`}
          </button>
        </div>
      </div>
    </section>
  );
}
