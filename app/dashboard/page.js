'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import DownloadPanel from '../components/DownloadPanel';
import { useLang } from '../components/LangProvider';
import { buildReport } from '@/lib/report';

const EMPTY_FILTERS = {
  scope: 'all',
  batch: '',
  corporate: '',
  host: '',
  date: '',
  status: '',
  hasUrl: '',
  q: '',
};

function IconLayers() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="12 3 21 8 12 13 3 8 12 3" />
      <polyline points="3 12.5 12 17.5 21 12.5" />
      <polyline points="3 17 12 22 21 17" />
    </svg>
  );
}

function IconBuilding() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="3" width="16" height="18" rx="1.5" />
      <path d="M9 8h1m4 0h1M9 12h1m4 0h1M9 16h6" />
    </svg>
  );
}

function IconLink() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 1 0-7.07-7.07L10.7 5.22" />
      <path d="M14 11a5 5 0 0 0-7.07 0L4.81 13.12a5 5 0 0 0 7.07 7.07l1.41-1.41" />
    </svg>
  );
}

function IconShieldAlert() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3 4 6v6c0 5 3.4 8.5 8 9 4.6-.5 8-4 8-9V6l-8-3Z" />
      <path d="M12 8v4m0 4h.01" />
    </svg>
  );
}

function IconShieldCheck() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3 4 6v6c0 5 3.4 8.5 8 9 4.6-.5 8-4 8-9V6l-8-3Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function DonutChart({ pct, valid, invalid, t, fmtNum }) {
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, pct || 0));
  const dash = (clamped / 100) * circumference;

  return (
    <div className="donut-wrap">
      <svg className="donut-svg" viewBox="0 0 128 128" role="img" aria-label={`${clamped}%`}>
        <circle cx="64" cy="64" r={radius} fill="none" stroke="#e8edf4" strokeWidth="13" />
        {valid + invalid > 0 && (
          <>
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke="#c98212"
              strokeWidth="13"
              strokeDasharray={`${circumference} ${circumference}`}
              transform="rotate(-90 64 64)"
            />
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke="#1b7a52"
              strokeWidth="13"
              strokeDasharray={`${dash} ${circumference}`}
              transform="rotate(-90 64 64)"
            />
          </>
        )}
        <text x="64" y="61" textAnchor="middle" fontSize="21" fontWeight="700" fill="#0f2744">
          {clamped}%
        </text>
        <text x="64" y="78" textAnchor="middle" fontSize="11" fill="#607085">
          {t('passed')}
        </text>
      </svg>
      <div className="donut-legend">
        <div className="legend-row">
          <span><i className="dot" style={{ background: '#1b7a52' }} />{t('chartLegendValid')}</span>
          <b>{fmtNum(valid)} {t('itemsUnit')}</b>
        </div>
        <div className="legend-row">
          <span><i className="dot" style={{ background: '#c98212' }} />{t('chartLegendInvalid')}</span>
          <b>{fmtNum(invalid)} {t('itemsUnit')}</b>
        </div>
      </div>
    </div>
  );
}

function HorizontalBars({ items, maxValue, labelKey, subKey, valueKey, onSelect, emptyText, clickHint, fmtNum }) {
  if (!items.length) return <p className="muted">{emptyText}</p>;
  const max = maxValue || Math.max(...items.map((x) => x[valueKey] || 0), 1);

  return (
    <div className="bar-list">
      {items.map((item) => {
        const val = item[valueKey] || 0;
        const pct = Math.round((val / max) * 100);
        const invalidPct = item.total ? Math.round((item.invalid / item.total) * pct) : 0;
        const validPct = Math.max(0, pct - invalidPct);
        return (
          <div
            key={item.key || item[labelKey]}
            className={onSelect ? 'bar-item clickable' : 'bar-item'}
            onClick={onSelect ? () => onSelect(item) : undefined}
            title={onSelect ? clickHint : undefined}
          >
            <div className="bar-head">
              <span className="bar-title">
                {item[labelKey]}
                {subKey && item[subKey] && item[subKey] !== '-' ? (
                  <span className="muted mono"> ({item[subKey]})</span>
                ) : null}
              </span>
              <b className="num">{fmtNum(val)}</b>
            </div>
            <div className="bar-track">
              {item.invalid !== undefined ? (
                <>
                  <div className="bar-fill" style={{ width: `${validPct}%` }} />
                  {invalidPct > 0 && <div className="bar-fill warn" style={{ width: `${invalidPct}%` }} />}
                </>
              ) : (
                <div className="bar-fill" style={{ width: `${pct}%` }} />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function DashboardPage() {
  const { t, fmtNum, fmtDT, trProblem } = useLang();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('overview');
  const [showDownloadPanel, setShowDownloadPanel] = useState(false);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.batch || filters.scope === 'latest') count += 1;
    for (const k of ['corporate', 'host', 'date', 'status', 'hasUrl', 'q']) {
      if (filters[k]) count += 1;
    }
    return count;
  }, [filters]);

  const queryString = useMemo(() => {
    const sp = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (k === 'scope' && v === 'all') return;
      if (v) sp.set(k, v);
    });
    return sp.toString();
  }, [filters]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const url = queryString ? `/api/report?${queryString}` : '/api/report';
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data && data.summary) {
          setReport(data);
          return;
        }
      }
      const recRes = await fetch('/api/records', { cache: 'no-store' });
      if (!recRes.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const errJson = await res.json();
          if (errJson?.error) detail = errJson.error;
        } catch {}
        throw new Error(detail);
      }
      const rows = await recRes.json();
      setReport(buildReport(Array.isArray(rows) ? rows : [], filters));
    } catch (e) {
      setError(`${t('dashLoadError')}: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }, [queryString, filters, t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadReport();
    }, filters.q ? 200 : 0);
    return () => clearTimeout(timer);
  }, [loadReport, filters.q]);

  const exportSummaryUrl = queryString ? `/api/report/export?${queryString}` : '/api/report/export';
  const nbtcScopeQuery = filters.batch
    ? `batch=${encodeURIComponent(filters.batch)}`
    : filters.scope === 'latest'
      ? 'scope=latest'
      : 'scope=all';
  const senderExportUrl = `/api/export?type=sender&${nbtcScopeQuery}`;
  const urlExportUrl = `/api/export?type=url&${nbtcScopeQuery}`;
  const summary = report?.summary;
  const batches = report?.availableFilters?.batches || [];
  const latestBatch = report?.availableFilters?.latestBatch || null;
  const scopeSelectValue = filters.batch ? `batch:${filters.batch}` : filters.scope;

  function setFilter(key, value) {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }

  function handleScopeSelect(val) {
    if (val === 'all') {
      setFilters((prev) => ({ ...prev, scope: 'all', batch: '' }));
    } else if (val === 'latest') {
      setFilters((prev) => ({ ...prev, scope: 'latest', batch: '' }));
    } else if (val.startsWith('batch:')) {
      setFilters((prev) => ({ ...prev, scope: 'all', batch: val.slice(6) }));
    }
  }

  return (
    <main>
      {/* Print-only Official Document Header */}
      <div className="print-only print-banner">
        <div style={{ fontSize: 12, fontWeight: 600, color: '#607085' }}>NBTC COMPLIANCE REPORT</div>
        <h1 style={{ fontSize: 18 }}>{t('dashPrintTitle')}</h1>
        <div className="muted">
          {t('dashGeneratedAt')}: {report ? fmtDT(report.generatedAt) : '-'}
          {' · '}
          {activeFilterCount > 0 ? t('dashUsingFilters', { n: activeFilterCount }) : t('dashAllSystemData')}
        </div>
      </div>

      {/* Screen Header */}
      <div className="page-header no-print">
        <div>
          <div className="page-kicker">{t('dashKicker')}</div>
          <h1>{t('dashTitle')}</h1>
          <div className="page-sub">
            {report
              ? `${t('dashUpdatedAt')}: ${fmtDT(report.generatedAt)} · ${t('dashShowing')} ${fmtNum(summary.total)} ${t('dashFromTotal')} ${fmtNum(report.totalInDb)} ${t('itemsUnit')}`
              : t('dashLoadingReport')}
          </div>
        </div>
        <div className="header-actions">
          <div className="inline-scope">
            <span>{t('dashDownloadScope')}</span>
            <select
              aria-label={t('dashDownloadScope')}
              value={scopeSelectValue}
              onChange={(e) => handleScopeSelect(e.target.value)}
            >
              <option value="all">{t('dashAllInSystem')} ({fmtNum(report?.totalInDb || 0)})</option>
              {latestBatch && (
                <option value="latest">{t('latestBatchOpt')} ({fmtNum(latestBatch.count)})</option>
              )}
              {batches.length > 1 && (
                <optgroup label={t('specificBatchGroup')}>
                  {batches.map((b) => (
                    <option key={b.imported_at} value={`batch:${b.imported_at}`}>
                      {fmtDT(b.imported_at)} ({fmtNum(b.count)})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
          <button type="button" onClick={() => setShowDownloadPanel((s) => !s)}>
            {showDownloadPanel ? t('dashMultiDlClose') : t('dashMultiDlOpen')}
          </button>
          <a className="btn secondary" href={exportSummaryUrl}>
            {t('dashExportSummary')}
          </a>
          <button type="button" className="secondary" onClick={() => window.print()}>
            {t('dashPrintPdf')}
          </button>
          <button type="button" className="secondary" onClick={loadReport} disabled={loading}>
            {loading ? t('loading') : t('refresh')}
          </button>
        </div>
      </div>

      {/* Multi-Select Download Panel */}
      {showDownloadPanel && report && (
        <DownloadPanel
          batches={batches}
          totalRecords={report.totalInDb}
          totalUrls={batches.reduce((sum, b) => sum + (b.urls || 0), 0)}
          defaultFiles={{ sender: true, url: true, summary: true }}
          extraSummaryParams={queryString}
        />
      )}

      {/* Filter Panel */}
      <section className="box no-print" aria-label={t('dashFilterTitle')}>
        <div className="section-head">
          <div className="row" style={{ alignItems: 'center' }}>
            <h2>{t('dashFilterTitle')}</h2>
            {activeFilterCount > 0 && (
              <span className="badge info">{t('dashFilteringBadge', { n: activeFilterCount })}</span>
            )}
          </div>
          {activeFilterCount > 0 && (
            <button type="button" className="secondary sm" onClick={() => setFilters(EMPTY_FILTERS)}>
              {t('dashClearFilters')}
            </button>
          )}
        </div>
        <div className="filter-grid">
          <label>
            {t('dashFilterBatch')}
            <select value={scopeSelectValue} onChange={(e) => handleScopeSelect(e.target.value)}>
              <option value="all">{t('dashAllInSystem')} ({fmtNum(report?.totalInDb || 0)} {t('itemsUnit')})</option>
              {latestBatch && (
                <option value="latest">
                  {t('latestBatchOpt')} ({fmtNum(latestBatch.count)} {t('itemsUnit')})
                </option>
              )}
              {batches.length > 1 && (
                <optgroup label={t('specificBatchGroup')}>
                  {batches.map((b) => (
                    <option key={b.imported_at} value={`batch:${b.imported_at}`}>
                      {fmtDT(b.imported_at)} ({fmtNum(b.count)} {t('itemsUnit')})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          <label>
            {t('dashFilterCorp')}
            <select value={filters.corporate} onChange={(e) => setFilter('corporate', e.target.value)}>
              <option value="">{t('all')} ({report?.availableFilters.corporates.length || 0})</option>
              {report?.availableFilters.corporates.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.corporateName} {c.corporate_id ? `(${c.corporate_id})` : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('dashFilterHost')}
            <select value={filters.host} onChange={(e) => setFilter('host', e.target.value)}>
              <option value="">{t('all')} ({report?.availableFilters.hosts.length || 0})</option>
              {report?.availableFilters.hosts.map((h) => (
                <option key={h.key} value={h.key}>
                  {h.hostName} {h.host_id ? `(${h.host_id})` : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('dashFilterDate')}
            <select value={filters.date} onChange={(e) => setFilter('date', e.target.value)}>
              <option value="">{t('dashAllDates')}</option>
              {report?.availableFilters.dates.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </label>
          <label>
            {t('dashFilterStatus')}
            <select value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
              <option value="">{t('all')}</option>
              <option value="valid">{t('validOnlyOpt')}</option>
              <option value="invalid">{t('invalidOnlyOpt')}</option>
            </select>
          </label>
          <label>
            {t('dashFilterUrl')}
            <select value={filters.hasUrl} onChange={(e) => setFilter('hasUrl', e.target.value)}>
              <option value="">{t('all')}</option>
              <option value="yes">{t('dashHasUrlYes')}</option>
              <option value="no">{t('dashHasUrlNo')}</option>
            </select>
          </label>
          <label>
            {t('dashFilterSearch')}
            <input
              placeholder={t('dashSearchPlaceholder')}
              value={filters.q}
              onChange={(e) => setFilter('q', e.target.value)}
            />
          </label>
        </div>
      </section>

      {error && (
        <div className="alert danger" role="alert" style={{ marginBottom: 16 }}>
          <span>{error}</span>
          <button type="button" className="secondary sm" onClick={loadReport}>{t('dashRetry')}</button>
        </div>
      )}

      {report && report.totalInDb === 0 && (
        <div className="box empty-state">
          <h2>{t('dashEmptyDbTitle')}</h2>
          <p>{t('dashEmptyDbDesc')}</p>
          <Link href="/" className="btn" style={{ marginTop: 8 }}>{t('dashGoImport')}</Link>
        </div>
      )}

      {report && report.totalInDb > 0 && (
        <>
          {/* Executive KPI Cards */}
          <section className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-top">
                <div>
                  <div className="kpi-label">{t('kpiTotalSenders')}</div>
                  <div className="kpi-value">{fmtNum(summary.total)}</div>
                </div>
                <div className="kpi-icon" aria-hidden="true"><IconLayers /></div>
              </div>
              <div className="kpi-sub">
                {t('passed')} <b>{fmtNum(summary.valid)}</b> {t('itemsUnit')} ({summary.readinessPct}%)
              </div>
            </div>

            <div className="kpi-card gold">
              <div className="kpi-top">
                <div>
                  <div className="kpi-label">{t('dashKpiCorpHost')}</div>
                  <div className="kpi-value">{fmtNum(summary.uniqueCorporates)} / {fmtNum(summary.uniqueHosts)}</div>
                </div>
                <div className="kpi-icon gold" aria-hidden="true"><IconBuilding /></div>
              </div>
              <div className="kpi-sub">
                {t('dashKpiCorpHostSub', { c: fmtNum(summary.uniqueCorporates), h: fmtNum(summary.uniqueHosts) })}
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-top">
                <div>
                  <div className="kpi-label">{t('dashKpiUrls')}</div>
                  <div className="kpi-value">{fmtNum(summary.totalUrls)}</div>
                </div>
                <div className="kpi-icon" aria-hidden="true"><IconLink /></div>
              </div>
              <div className="kpi-sub">
                {t('dashKpiUrlsSub', { d: fmtNum(summary.uniqueDomains), y: fmtNum(summary.withUrl), n: fmtNum(summary.withoutUrl) })}
              </div>
            </div>

            <div className={`kpi-card ${summary.invalid > 0 ? 'danger' : 'ok'}`}>
              <div className="kpi-top">
                <div>
                  <div className="kpi-label">{t('kpiIssues')}</div>
                  <div className="kpi-value">{fmtNum(summary.invalid)}</div>
                </div>
                <div className={`kpi-icon ${summary.invalid > 0 ? 'danger' : 'ok'}`} aria-hidden="true">
                  {summary.invalid > 0 ? <IconShieldAlert /> : <IconShieldCheck />}
                </div>
              </div>
              <div className="kpi-sub">
                {summary.invalid === 0
                  ? t('dashKpiIssuesClean')
                  : t('dashKpiIssuesDetail', {
                      dup: fmtNum(summary.duplicateCount),
                      miss: fmtNum(summary.missingRequiredCount),
                      id: fmtNum(summary.invalidIdCount),
                    })}
              </div>
            </div>
          </section>

          {/* Formal Underline Report Tabs */}
          <div className="tabs no-print" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'overview'}
              className={`tab-btn ${tab === 'overview' ? 'active' : ''}`}
              onClick={() => setTab('overview')}
            >
              {t('tabOverview')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'entities'}
              className={`tab-btn ${tab === 'entities' ? 'active' : ''}`}
              onClick={() => setTab('entities')}
            >
              {t('tabEntities')}
              <span className="tab-count">{fmtNum(report.byCorporate.length)}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'domains'}
              className={`tab-btn ${tab === 'domains' ? 'active' : ''}`}
              onClick={() => setTab('domains')}
            >
              {t('tabDomains')}
              <span className="tab-count">{fmtNum(report.byDomain.length)}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'issues'}
              className={`tab-btn ${tab === 'issues' ? 'active' : ''}`}
              onClick={() => setTab('issues')}
            >
              {t('tabIssues')}
              <span className="tab-count">{fmtNum(report.issues.length)}</span>
            </button>
          </div>

          {/* TAB 1: Overview */}
          {tab === 'overview' && (
            <>
              <div className="chart-grid">
                <div className="chart-card">
                  <div className="section-head">
                    <h2>{t('chartReadinessTitle')}</h2>
                    <span className={`badge ${summary.invalid === 0 ? 'ok' : 'warn'}`}>
                      {summary.invalid === 0 ? t('chartReadyBadge') : t('chartPendingBadge', { n: fmtNum(summary.invalid) })}
                    </span>
                  </div>
                  <DonutChart pct={summary.readinessPct} valid={summary.valid} invalid={summary.invalid} t={t} fmtNum={fmtNum} />
                  <div className="bar-list" style={{ marginTop: 18 }}>
                    <div className="bar-item">
                      <div className="bar-head">
                        <span>{t('chartIssueDup')}</span>
                        <b className="num">{fmtNum(summary.duplicateCount)}</b>
                      </div>
                      <div className="bar-track">
                        <div
                          className="bar-fill danger"
                          style={{ width: `${summary.total ? (summary.duplicateCount / summary.total) * 100 : 0}%` }}
                        />
                      </div>
                    </div>
                    <div className="bar-item">
                      <div className="bar-head">
                        <span>{t('chartIssueMissing')}</span>
                        <b className="num">{fmtNum(summary.missingRequiredCount)}</b>
                      </div>
                      <div className="bar-track">
                        <div
                          className="bar-fill warn"
                          style={{ width: `${summary.total ? (summary.missingRequiredCount / summary.total) * 100 : 0}%` }}
                        />
                      </div>
                    </div>
                    <div className="bar-item">
                      <div className="bar-head">
                        <span>{t('chartIssueId')}</span>
                        <b className="num">{fmtNum(summary.invalidIdCount)}</b>
                      </div>
                      <div className="bar-track">
                        <div
                          className="bar-fill warn"
                          style={{ width: `${summary.total ? (summary.invalidIdCount / summary.total) * 100 : 0}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="chart-card">
                  <div className="section-head">
                    <h2>{t('chartUrlCoverageTitle')}</h2>
                    <span className="muted">{t('chartUniqueDomains', { n: fmtNum(summary.uniqueDomains) })}</span>
                  </div>
                  <div className="bar-list" style={{ marginBottom: 18 }}>
                    <div className="bar-item">
                      <div className="bar-head">
                        <span>{t('chartUrlRatio')}</span>
                        <b>{t('chartHasLinkPct', { pct: summary.total ? Math.round((summary.withUrl / summary.total) * 100) : 0 })}</b>
                      </div>
                      <div className="bar-track" style={{ height: 12 }}>
                        <div
                          className="bar-fill ok"
                          style={{ width: `${summary.total ? (summary.withUrl / summary.total) * 100 : 0}%` }}
                        />
                        <div
                          className="bar-fill muted-bar"
                          style={{ width: `${summary.total ? (summary.withoutUrl / summary.total) * 100 : 0}%` }}
                        />
                      </div>
                      <div className="between muted">
                        <span>{t('chartHasLinkLabel')} <b>{fmtNum(summary.withUrl)}</b> {t('itemsUnit')}</span>
                        <span>{t('chartNoLinkLabel')} <b>{fmtNum(summary.withoutUrl)}</b> {t('itemsUnit')}</span>
                      </div>
                    </div>
                  </div>

                  <h3>{t('chartTopDomains')}</h3>
                  <HorizontalBars
                    items={report.byDomain.slice(0, 6)}
                    labelKey="domain"
                    valueKey="senderCount"
                    emptyText={t('chartNoDomains')}
                    fmtNum={fmtNum}
                  />
                </div>
              </div>

              <div className="chart-grid">
                <div className="chart-card">
                  <div className="section-head">
                    <h2>{t('chartTopCorpTitle')}</h2>
                    <span className="muted">{t('chartClickFilter')}</span>
                  </div>
                  <HorizontalBars
                    items={report.byCorporate.slice(0, 8)}
                    labelKey="corporateName"
                    subKey="corporate_id"
                    valueKey="total"
                    onSelect={(c) => setFilter('corporate', filters.corporate === c.key ? '' : c.key)}
                    emptyText={t('chartNoCorp')}
                    clickHint={t('chartClickFilter')}
                    fmtNum={fmtNum}
                  />
                </div>

                <div className="chart-card">
                  <div className="section-head">
                    <h2>{t('chartTopHostTitle')}</h2>
                    <span className="muted">{t('chartClickFilter')}</span>
                  </div>
                  <HorizontalBars
                    items={report.byHost.slice(0, 8)}
                    labelKey="hostName"
                    subKey="host_id"
                    valueKey="total"
                    onSelect={(h) => setFilter('host', filters.host === h.key ? '' : h.key)}
                    emptyText={t('chartNoHost')}
                    clickHint={t('chartClickFilter')}
                    fmtNum={fmtNum}
                  />
                </div>
              </div>

              {/* Daily Import History */}
              <section className="box">
                <div className="section-head">
                  <h2>{t('dailyTitle')}</h2>
                  <div className="row no-print">
                    <a className="btn secondary sm" href={senderExportUrl}>{t('formSenderBtn')}</a>
                    <a className="btn secondary sm" href={urlExportUrl}>{t('formUrlBtn')}</a>
                  </div>
                </div>
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>{t('colImportDate')}</th>
                        <th className="num">{t('colBatchCount')}</th>
                        <th className="num">{t('colTotalRows')}</th>
                        <th className="num">{t('colValidRows')}</th>
                        <th className="num">{t('colInvalidRows')}</th>
                        <th>{t('colLatestImportTime')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.byDate.map((d) => (
                        <tr
                          key={d.date}
                          className="clickable"
                          onClick={() => setFilter('date', filters.date === d.date ? '' : d.date)}
                          title={t('chartClickFilter')}
                        >
                          <td className="mono">{d.date}</td>
                          <td className="num">{fmtNum(d.batchCount)}</td>
                          <td className="num"><b>{fmtNum(d.total)}</b></td>
                          <td className="num"><span className="badge ok">{fmtNum(d.valid)}</span></td>
                          <td className="num">
                            {d.invalid > 0
                              ? <span className="badge warn">{fmtNum(d.invalid)}</span>
                              : <span className="muted">0</span>}
                          </td>
                          <td className="muted">{fmtDT(d.batches[0]?.imported_at)}</td>
                        </tr>
                      ))}
                      {!report.byDate.length && (
                        <tr><td colSpan={6} className="empty-state">{t('noFilteredData')}</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {/* TAB 2: By Corporate & Host */}
          {tab === 'entities' && (
            <>
              <section className="box">
                <div className="section-head">
                  <h2>{t('corpReportTitle')} ({fmtNum(report.byCorporate.length)} {t('entitiesUnit')})</h2>
                  <span className="muted">{t('clickRowCorp')}</span>
                </div>
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>{t('colCorpId')}</th>
                        <th>{t('colCorpName')}</th>
                        <th className="num">{t('colTotalSenders')}</th>
                        <th className="num">{t('colValidRows')}</th>
                        <th className="num">{t('colInvalidRows')}</th>
                        <th className="num">{t('colReadiness')}</th>
                        <th className="num">{t('colHostsCount')}</th>
                        <th className="num">{t('colUrlCount')}</th>
                        <th className="num">{t('colUniqueDomains')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.byCorporate.map((c) => (
                        <tr
                          key={c.key}
                          className={`clickable ${c.invalid > 0 ? 'warn' : ''}`}
                          onClick={() => setFilter('corporate', filters.corporate === c.key ? '' : c.key)}
                        >
                          <td className="mono">{c.corporate_id}</td>
                          <td><b>{c.corporateName}</b></td>
                          <td className="num">{fmtNum(c.total)}</td>
                          <td className="num">{fmtNum(c.valid)}</td>
                          <td className="num">{fmtNum(c.invalid)}</td>
                          <td className="num">
                            <span className={`badge ${c.readinessPct === 100 ? 'ok' : 'warn'}`}>
                              {c.readinessPct}%
                            </span>
                          </td>
                          <td className="num">{fmtNum(c.hostsCount)}</td>
                          <td className="num">{fmtNum(c.urls)}</td>
                          <td className="num">{fmtNum(c.domainsCount)}</td>
                        </tr>
                      ))}
                      {!report.byCorporate.length && (
                        <tr><td colSpan={9} className="empty-state">{t('noFilteredData')}</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="box">
                <div className="section-head">
                  <h2>{t('hostReportTitle')} ({fmtNum(report.byHost.length)} {t('entitiesUnit')})</h2>
                  <span className="muted">{t('clickRowHost')}</span>
                </div>
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>{t('colHostId')}</th>
                        <th>{t('colHostName')}</th>
                        <th className="num">{t('colTotalSenders')}</th>
                        <th className="num">{t('colValidRows')}</th>
                        <th className="num">{t('colInvalidRows')}</th>
                        <th className="num">{t('colReadiness')}</th>
                        <th className="num">{t('colCorpsCount')}</th>
                        <th className="num">{t('colUrlCount')}</th>
                        <th className="num">{t('colUniqueDomains')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.byHost.map((h) => (
                        <tr
                          key={h.key}
                          className={`clickable ${h.invalid > 0 ? 'warn' : ''}`}
                          onClick={() => setFilter('host', filters.host === h.key ? '' : h.key)}
                        >
                          <td className="mono">{h.host_id}</td>
                          <td><b>{h.hostName}</b></td>
                          <td className="num">{fmtNum(h.total)}</td>
                          <td className="num">{fmtNum(h.valid)}</td>
                          <td className="num">{fmtNum(h.invalid)}</td>
                          <td className="num">
                            <span className={`badge ${h.readinessPct === 100 ? 'ok' : 'warn'}`}>
                              {h.readinessPct}%
                            </span>
                          </td>
                          <td className="num">{fmtNum(h.corporatesCount)}</td>
                          <td className="num">{fmtNum(h.urls)}</td>
                          <td className="num">{fmtNum(h.domainsCount)}</td>
                        </tr>
                      ))}
                      {!report.byHost.length && (
                        <tr><td colSpan={9} className="empty-state">{t('noFilteredData')}</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {/* TAB 3: Domains & URLs */}
          {tab === 'domains' && (
            <>
              <section className="box">
                <div className="section-head">
                  <h2>{t('domainReportTitle')} ({fmtNum(report.byDomain.length)} {t('domainsUnit')})</h2>
                  <a className="btn secondary sm no-print" href={urlExportUrl}>
                    {t('exportUrlNcsaBtn')}
                  </a>
                </div>
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>{t('colDomain')}</th>
                        <th className="num">{t('colSenderCount')}</th>
                        <th className="num">{t('colUrlCount')}</th>
                        <th>{t('colSendersUsing')}</th>
                        <th>{t('colCorporates')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.byDomain.map((d) => (
                        <tr key={d.domain}>
                          <td className="mono"><b>{d.domain}</b></td>
                          <td className="num">{fmtNum(d.senderCount)}</td>
                          <td className="num">{fmtNum(d.urlCount)}</td>
                          <td>{d.senders.join(', ')}</td>
                          <td>{d.corporates.join(', ')}</td>
                        </tr>
                      ))}
                      {!report.byDomain.length && (
                        <tr><td colSpan={5} className="empty-state">{t('noDomainsFiltered')}</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="box">
                <div className="section-head">
                  <h2>{t('noUrlTitle')} ({fmtNum(report.withoutUrlRows.length)} {t('itemsUnit')})</h2>
                  <span className="muted">{t('noUrlSub')}</span>
                </div>
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Sender Name</th>
                        <th>{t('colCorpName')}</th>
                        <th>{t('colCorpId')}</th>
                        <th>{t('colHostName')}</th>
                        <th>{t('colImportDate')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.withoutUrlRows.map((r) => (
                        <tr key={r.id}>
                          <td><b>{r.senderName || '-'}</b></td>
                          <td>{r.corporateName || '-'}</td>
                          <td className="mono">{r.corporate_id || '-'}</td>
                          <td>{r.hostName || '-'}</td>
                          <td className="mono">{r.importDate}</td>
                        </tr>
                      ))}
                      {!report.withoutUrlRows.length && (
                        <tr><td colSpan={5} className="empty-state">{t('allHaveUrls')}</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {/* TAB 4: Validation / Issues */}
          {tab === 'issues' && (
            <section className="box">
              <div className="section-head">
                <h2>{t('issuesReportTitle')} ({fmtNum(report.issues.length)} {t('itemsUnit')})</h2>
                <Link className="btn secondary sm no-print" href="/">
                  {t('goManageFixBtn')}
                </Link>
              </div>
              {report.issues.length === 0 ? (
                <div className="alert ok">
                  <span>{t('noIssuesBanner')}</span>
                </div>
              ) : (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th className="num">ID</th>
                        <th>Sender Name</th>
                        <th>{t('colCorpName')}</th>
                        <th>{t('colCorpId')}</th>
                        <th>{t('colHostName')}</th>
                        <th>{t('colIssueDetails')}</th>
                        <th>{t('colImportDate')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.issues.map((item) => (
                        <tr key={item.id} className="warn">
                          <td className="num">{item.id}</td>
                          <td><b>{item.senderName || t('unspecified')}</b></td>
                          <td>{item.corporateName || t('unspecified')}</td>
                          <td className="mono">{item.corporate_id || t('unspecified')}</td>
                          <td>{item.hostName || '-'}</td>
                          <td>
                            {item.problems.map((p) => (
                              <span key={p} className="badge danger" style={{ marginRight: 4 }}>{trProblem(p)}</span>
                            ))}
                          </td>
                          <td className="mono">{item.importDate}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}
