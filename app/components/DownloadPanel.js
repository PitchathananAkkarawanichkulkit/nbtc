'use client';
import { useEffect, useMemo, useState } from 'react';
import { useLang } from './LangProvider';

function parseFilename(disposition, fallback) {
  const match = /filename="([^"]+)"/i.exec(disposition || '');
  return match ? match[1] : fallback;
}

async function triggerFileDownload(url, fallbackName) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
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

export default function DownloadPanel({
  batches = [],
  totalRecords = 0,
  totalUrls = 0,
  latestTrigger = 0,
  defaultFiles = { sender: true, url: true, summary: false },
  extraSummaryParams = '',
}) {
  const { t, fmtNum, fmtDT } = useLang();
  const [selectedBatches, setSelectedBatches] = useState([]);
  const [selectedFiles, setSelectedFiles] = useState(defaultFiles);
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

  const scopeQuery = useMemo(() => {
    if (allSelected) return 'scope=all';
    if (isLatestOnly) return 'scope=latest';
    if (selectedBatches.length > 0) {
      return `batches=${encodeURIComponent(selectedBatches.join(','))}`;
    }
    return '';
  }, [allSelected, isLatestOnly, selectedBatches]);

  const fileItems = useMemo(() => {
    const items = [];
    if (selectedFiles.sender && stats.count > 0) {
      items.push({
        key: 'sender',
        url: `/api/export?type=sender&${scopeQuery}`,
        fallback: 'Form_Sender_Name_To_NBTC.xlsx',
      });
    }
    if (selectedFiles.url && stats.urls > 0) {
      items.push({
        key: 'url',
        url: `/api/export?type=url&${scopeQuery}`,
        fallback: 'Form_Check_URL_To_NBTC___NCSA.xlsx',
      });
    }
    if (selectedFiles.summary && stats.count > 0) {
      const sp = new URLSearchParams(extraSummaryParams || '');
      sp.delete('scope');
      sp.delete('batch');
      sp.delete('batches');
      if (allSelected) sp.set('scope', 'all');
      else if (isLatestOnly) sp.set('scope', 'latest');
      else if (selectedBatches.length > 0) sp.set('batches', selectedBatches.join(','));
      const qs = sp.toString();
      items.push({
        key: 'summary',
        url: qs ? `/api/report/export?${qs}` : '/api/report/export',
        fallback: 'NBTC_Summary_Report.xlsx',
      });
    }
    return items;
  }, [selectedFiles, stats.count, stats.urls, scopeQuery, extraSummaryParams, allSelected, isLatestOnly, selectedBatches]);

  async function handleDownloadSelected() {
    if (!fileItems.length || !selectedBatches.length) return;
    setDownloading(true);
    setDownloadMsg('');
    try {
      for (let i = 0; i < fileItems.length; i += 1) {
        await triggerFileDownload(fileItems[i].url, fileItems[i].fallback);
        if (i < fileItems.length - 1) {
          await new Promise((r) => setTimeout(r, 300));
        }
      }
      setDownloadMsg(t('dlDoneMsg', { n: fileItems.length }));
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
            disabled={downloading || !selectedBatches.length || !fileItems.length}
            onClick={handleDownloadSelected}
          >
            {downloading
              ? t('dlDownloading')
              : `${t('dlButton')} (${fmtNum(fileItems.length)} ${t('filesUnit')})`}
          </button>
        </div>
      </div>
    </section>
  );
}
