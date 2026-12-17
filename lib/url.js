export function splitUrls(s) {
  return String(s || '').split(/[\s,;|"]+/).filter((x) => x.includes('.'));
}

export function toFullUrl(raw) {
  const cleaned = String(raw || '').trim().replace(/^["']+|["']+$/g, '');
  if (!cleaned || !cleaned.includes('.')) return '';

  const hasScheme = /^https?:\/\//i.test(cleaned);
  const scheme = hasScheme ? cleaned.slice(0, cleaned.indexOf('://') + 3).toLowerCase() : 'https://';
  const rest = hasScheme ? cleaned.slice(cleaned.indexOf('://') + 3) : cleaned;

  const cutIdx = rest.search(/[/?#]/);
  if (cutIdx === -1) return `${scheme}${rest.toLowerCase()}`;
  return `${scheme}${rest.slice(0, cutIdx).toLowerCase()}${rest.slice(cutIdx)}`;
}

export function extractHostname(raw) {
  const full = toFullUrl(raw);
  if (!full) return '';
  try {
    return new URL(full).hostname.toLowerCase().replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function extractUniqueDomains(raw) {
  const list = Array.isArray(raw) ? raw : splitUrls(raw);
  return [...new Set(list.map(extractHostname).filter(Boolean))];
}

export function formatLinkDomain(raw) {
  const domains = extractUniqueDomains(raw);
  return domains.length ? `"${domains.join(', ')}"` : '"NULL"';
}
