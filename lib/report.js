import { extractHostname, extractUniqueDomains, formatLinkDomain, toFullUrl } from './url.js';

export const REQUIRED_FIELDS = ['corporateName', 'corporate_id', 'senderName'];

const TH_DATE_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' });

export function toThaiDate(iso) {
  if (!iso) return 'ไม่ระบุวันที่';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'ไม่ระบุวันที่';
  return TH_DATE_FMT.format(d);
}

export function extractDomains(row) {
  const fromDomain = extractUniqueDomains(row.link_domain);
  if (fromDomain.length > 0) return fromDomain;
  return extractUniqueDomains(Array.isArray(row.links) ? row.links : []);
}

export function annotateRecords(rows) {
  const seen = {};
  for (const r of rows) {
    seen[r.senderName] = (seen[r.senderName] || 0) + 1; // แยกตัวพิมพ์เล็ก/ใหญ่
  }
  return rows.map((r) => {
    const isDuplicate = Boolean(r.senderName) && seen[r.senderName] > 1;
    const isMissingRequired = REQUIRED_FIELDS.some((k) => !r[k]);
    const isInvalidCorporateId = !/^\d{13}$/.test(String(r.corporate_id || ''));
    const problems = [
      isDuplicate && 'senderName ซ้ำ',
      isMissingRequired && 'ข้อมูลไม่ครบ',
      isInvalidCorporateId && 'corporate_id ไม่ใช่ 13 หลัก',
    ].filter(Boolean);
    const links = [...new Set((Array.isArray(r.links) ? r.links : []).map(toFullUrl).filter(Boolean))];
    const domains = extractDomains(r);
    return {
      ...r,
      links,
      link_url: links.join(', '),
      link_domain: formatLinkDomain(domains),
      domains,
      importDate: toThaiDate(r.imported_at),
      problems,
      problemText: problems.join(', '),
      hasProblem: problems.length > 0,
      flags: { isDuplicate, isMissingRequired, isInvalidCorporateId },
    };
  });
}

export function buildReport(allRows, filters = {}) {
  const annotatedAll = annotateRecords(allRows);

  // Build available filter options from full dataset
  const corpOptionsMap = new Map();
  const hostOptionsMap = new Map();
  const dateSet = new Set();
  const batchCounts = new Map();

  for (const r of annotatedAll) {
    const corpKey = r.corporate_id || r.corporateName || '(ไม่ระบุ)';
    if (!corpOptionsMap.has(corpKey)) {
      corpOptionsMap.set(corpKey, {
        key: corpKey,
        corporate_id: r.corporate_id || '',
        corporateName: r.corporateName || '(ไม่ระบุนิติบุคคล)',
      });
    }
    const hostKey = r.host_id || r.hostName || '(ไม่ระบุ)';
    if (!hostOptionsMap.has(hostKey)) {
      hostOptionsMap.set(hostKey, {
        key: hostKey,
        host_id: r.host_id || '',
        hostName: r.hostName || '(ไม่ระบุโฮสต์)',
      });
    }
    dateSet.add(r.importDate);
    if (r.imported_at) {
      if (!batchCounts.has(r.imported_at)) {
        batchCounts.set(r.imported_at, { imported_at: r.imported_at, count: 0, urls: 0 });
      }
      const bEntry = batchCounts.get(r.imported_at);
      bEntry.count += 1;
      bEntry.urls += r.links.length;
    }
  }

  const batches = [...batchCounts.values()]
    .sort((a, b) => b.imported_at.localeCompare(a.imported_at));
  const latestBatch = batches[0] || null;

  const availableFilters = {
    corporates: [...corpOptionsMap.values()].sort((a, b) => a.corporateName.localeCompare(b.corporateName, 'th')),
    hosts: [...hostOptionsMap.values()].sort((a, b) => a.hostName.localeCompare(b.hostName, 'th')),
    dates: [...dateSet].sort().reverse(),
    batches,
    latestBatch,
  };

  // Apply filters
  const scopeFilter = (filters.scope || 'all').trim(); // 'all' | 'latest'
  const batchFilter = (filters.batch || '').trim();
  const batchList = [
    ...(Array.isArray(filters.batches) ? filters.batches : String(filters.batches || '').split(',')),
    ...(batchFilter ? [batchFilter] : []),
  ].map((s) => String(s || '').trim()).filter(Boolean);
  const batchSet = batchList.length ? new Set(batchList) : null;
  const corporateFilter = (filters.corporate || '').trim();
  const hostFilter = (filters.host || '').trim();
  const dateFilter = (filters.date || '').trim();
  const statusFilter = (filters.status || '').trim(); // '' | 'valid' | 'invalid'
  const hasUrlFilter = (filters.hasUrl || '').trim(); // '' | 'yes' | 'no'
  const queryFilter = (filters.q || '').trim().toLowerCase();

  const rows = annotatedAll.filter((r) => {
    if (batchSet && !batchSet.has(r.imported_at)) return false;
    if (!batchSet && scopeFilter === 'latest' && latestBatch && r.imported_at !== latestBatch.imported_at) {
      return false;
    }
    if (corporateFilter) {
      const corpKey = r.corporate_id || r.corporateName || '(ไม่ระบุ)';
      if (corpKey !== corporateFilter) return false;
    }
    if (hostFilter) {
      const hostKey = r.host_id || r.hostName || '(ไม่ระบุ)';
      if (hostKey !== hostFilter) return false;
    }
    if (dateFilter && r.importDate !== dateFilter) return false;
    if (statusFilter === 'valid' && r.hasProblem) return false;
    if (statusFilter === 'invalid' && !r.hasProblem) return false;
    if (hasUrlFilter === 'yes' && r.links.length === 0) return false;
    if (hasUrlFilter === 'no' && r.links.length > 0) return false;
    if (queryFilter) {
      const hay = [r.corporateName, r.corporate_id, r.hostName, r.host_id, r.senderName, r.link_domain]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(queryFilter)) return false;
    }
    return true;
  });

  // Aggregations
  let valid = 0;
  let invalid = 0;
  let totalUrls = 0;
  let withUrl = 0;
  let withoutUrl = 0;
  let duplicateCount = 0;
  let missingRequiredCount = 0;
  let invalidIdCount = 0;

  const uniqueCorpSet = new Set();
  const uniqueHostSet = new Set();
  const uniqueDomainSet = new Set();
  const statusCounts = {};

  const corpMap = new Map();
  const hostMap = new Map();
  const domainMap = new Map();
  const dateMap = new Map();

  for (const r of rows) {
    if (r.hasProblem) invalid += 1;
    else valid += 1;

    if (r.flags.isDuplicate) duplicateCount += 1;
    if (r.flags.isMissingRequired) missingRequiredCount += 1;
    if (r.flags.isInvalidCorporateId) invalidIdCount += 1;

    const urlCount = r.links.length;
    totalUrls += urlCount;
    if (urlCount > 0) withUrl += 1;
    else withoutUrl += 1;

    const st = r.senderStatus || '(ไม่ระบุ)';
    statusCounts[st] = (statusCounts[st] || 0) + 1;

    const corpKey = r.corporate_id || r.corporateName || '(ไม่ระบุ)';
    if (r.corporate_id || r.corporateName) uniqueCorpSet.add(corpKey);

    if (!corpMap.has(corpKey)) {
      corpMap.set(corpKey, {
        key: corpKey,
        corporate_id: r.corporate_id || '-',
        corporateName: r.corporateName || '(ไม่ระบุนิติบุคคล)',
        total: 0,
        valid: 0,
        invalid: 0,
        urls: 0,
        withUrl: 0,
        domains: new Set(),
        hosts: new Set(),
      });
    }
    const cEntry = corpMap.get(corpKey);
    cEntry.total += 1;
    if (r.hasProblem) cEntry.invalid += 1;
    else cEntry.valid += 1;
    cEntry.urls += urlCount;
    if (urlCount > 0) cEntry.withUrl += 1;
    r.domains.forEach((d) => cEntry.domains.add(d));
    if (r.hostName || r.host_id) cEntry.hosts.add(r.host_id || r.hostName);

    const hostKey = r.host_id || r.hostName || '(ไม่ระบุ)';
    if (r.host_id || r.hostName) uniqueHostSet.add(hostKey);

    if (!hostMap.has(hostKey)) {
      hostMap.set(hostKey, {
        key: hostKey,
        host_id: r.host_id || '-',
        hostName: r.hostName || '(ไม่ระบุโฮสต์)',
        total: 0,
        valid: 0,
        invalid: 0,
        urls: 0,
        withUrl: 0,
        domains: new Set(),
        corporates: new Set(),
      });
    }
    const hEntry = hostMap.get(hostKey);
    hEntry.total += 1;
    if (r.hasProblem) hEntry.invalid += 1;
    else hEntry.valid += 1;
    hEntry.urls += urlCount;
    if (urlCount > 0) hEntry.withUrl += 1;
    r.domains.forEach((d) => hEntry.domains.add(d));
    if (r.corporateName || r.corporate_id) hEntry.corporates.add(corpKey);

    for (const d of r.domains) {
      uniqueDomainSet.add(d);
      if (!domainMap.has(d)) {
        domainMap.set(d, {
          domain: d,
          senderCount: 0,
          urlCount: 0,
          senders: [],
          corporates: new Set(),
          hosts: new Set(),
        });
      }
      const dEntry = domainMap.get(d);
      dEntry.senderCount += 1;
      dEntry.senders.push(r.senderName || '(ไม่ระบุ)');
      if (r.corporateName) dEntry.corporates.add(r.corporateName);
      if (r.hostName) dEntry.hosts.add(r.hostName);
    }
    // Count exact URLs per domain
    for (const u of r.links) {
      const host = extractHostname(u);
      if (host && domainMap.has(host)) {
        domainMap.get(host).urlCount += 1;
      }
    }

    if (!dateMap.has(r.importDate)) {
      dateMap.set(r.importDate, {
        date: r.importDate,
        total: 0,
        valid: 0,
        invalid: 0,
        batches: new Map(),
      });
    }
    const dtEntry = dateMap.get(r.importDate);
    dtEntry.total += 1;
    if (r.hasProblem) dtEntry.invalid += 1;
    else dtEntry.valid += 1;
    const batchKey = r.imported_at || 'ไม่ระบุเวลา';
    dtEntry.batches.set(batchKey, (dtEntry.batches.get(batchKey) || 0) + 1);
  }

  const total = rows.length;
  const readinessPct = total ? Math.round((valid / total) * 1000) / 10 : 0;

  const byCorporate = [...corpMap.values()]
    .map(({ domains, hosts, ...rest }) => ({
      ...rest,
      domainsCount: domains.size,
      hostsCount: hosts.size,
      readinessPct: rest.total ? Math.round((rest.valid / rest.total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.total - a.total || a.corporateName.localeCompare(b.corporateName, 'th'));

  const byHost = [...hostMap.values()]
    .map(({ domains, corporates, ...rest }) => ({
      ...rest,
      domainsCount: domains.size,
      corporatesCount: corporates.size,
      readinessPct: rest.total ? Math.round((rest.valid / rest.total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.total - a.total || a.hostName.localeCompare(b.hostName, 'th'));

  const byDomain = [...domainMap.values()]
    .map(({ corporates, hosts, ...rest }) => ({
      ...rest,
      corporates: [...corporates],
      hosts: [...hosts],
    }))
    .sort((a, b) => b.senderCount - a.senderCount || a.domain.localeCompare(b.domain));

  const byDate = [...dateMap.values()]
    .map(({ batches, ...rest }) => ({
      ...rest,
      batchCount: batches.size,
      batches: [...batches.entries()]
        .map(([imported_at, count]) => ({ imported_at, count }))
        .sort((a, b) => b.imported_at.localeCompare(a.imported_at)),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const issues = rows
    .filter((r) => r.hasProblem)
    .map((r) => ({
      id: r.id,
      corporateName: r.corporateName,
      corporate_id: r.corporate_id,
      hostName: r.hostName,
      host_id: r.host_id,
      senderName: r.senderName,
      sender_id: r.sender_id,
      problems: r.problems,
      problemText: r.problemText,
      imported_at: r.imported_at,
      importDate: r.importDate,
    }));

  const withoutUrlRows = rows
    .filter((r) => r.links.length === 0)
    .map((r) => ({
      id: r.id,
      corporateName: r.corporateName,
      corporate_id: r.corporate_id,
      hostName: r.hostName,
      senderName: r.senderName,
      sender_id: r.sender_id,
      imported_at: r.imported_at,
      importDate: r.importDate,
    }));

  return {
    generatedAt: new Date().toISOString(),
    totalInDb: annotatedAll.length,
    availableFilters,
    summary: {
      total,
      valid,
      invalid,
      readinessPct,
      uniqueCorporates: uniqueCorpSet.size,
      uniqueHosts: uniqueHostSet.size,
      totalUrls,
      uniqueDomains: uniqueDomainSet.size,
      withUrl,
      withoutUrl,
      duplicateCount,
      missingRequiredCount,
      invalidIdCount,
      statusCounts,
    },
    byCorporate,
    byHost,
    byDomain,
    byDate,
    issues,
    withoutUrlRows,
  };
}
