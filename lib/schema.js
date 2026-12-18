import { formatLinkDomain, splitUrls, toFullUrl } from './url.js';

export const FIXED = {
  licenseName: 'Tecknvoate Solutions Co., Ltd.', // ตรวจตัวสะกดก่อนยื่น
  juristic_id: '0125548000089',
  corporateType: 'C',
  senderStatus: '1',
  corporateOffense: 'N',
  senderOffense: 'N',
  registerDate: '',
  blockedDate: '',
  cancelDate: '',
  createdDate: '',
  lastModify: '',
  ownerTaxInfo: '0125548000089',
  objective: '',
  message: '',
};

export const DATE_FIELDS = ['registerDate', 'blockedDate', 'cancelDate', 'createdDate', 'lastModify'];
export const DATE_FIELD_SET = new Set(DATE_FIELDS);
export const MANUAL_EXTRA_FIELDS = ['senderOffense', ...DATE_FIELDS];

export const EDITABLE_FIELDS = [
  { key: 'corporateName', label: 'ชื่อนิติบุคคล (corporateName)', short: 'corporateName', required: true },
  { key: 'corporate_id', label: 'เลขนิติบุคคล 13 หลัก (corporate_id)', short: 'corporate_id', required: true, mono: true },
  { key: 'hostName', label: 'ชื่อโฮสต์ (hostName)', short: 'hostName' },
  { key: 'host_id', label: 'เลขทะเบียนโฮสต์ (host_id)', short: 'host_id', mono: true },
  { key: 'senderName', label: 'ชื่อผู้ส่ง (senderName)', short: 'senderName', required: true },
  { key: 'link_url', label: 'ลิงก์ URL เต็ม (link_url)', short: 'link_url', mono: true },
  { key: 'link_domain', label: 'โดเมน (link_domain)', short: 'link_domain', mono: true },
  { key: 'senderOffense', label: 'สถานะการกระทำผิดผู้ส่ง (senderOffense)', short: 'senderOffense', mono: true },
  { key: 'registerDate', label: 'วันที่ลงทะเบียน (registerDate)', short: 'registerDate', mono: true, isDate: true },
  { key: 'blockedDate', label: 'วันที่ระงับ (blockedDate)', short: 'blockedDate', mono: true, isDate: true },
  { key: 'cancelDate', label: 'วันที่ยกเลิก (cancelDate)', short: 'cancelDate', mono: true, isDate: true },
  { key: 'createdDate', label: 'วันที่สร้าง (createdDate)', short: 'createdDate', mono: true, isDate: true },
  { key: 'lastModify', label: 'วันที่แก้ไขล่าสุด (lastModify)', short: 'lastModify', mono: true, isDate: true },
  { key: 'ownerTaxInfo', label: 'Name - Taxpayer Identification Number of the individual/entity owning the Sender Name', short: 'ownerTaxInfo' },
  { key: 'objective', label: 'Objective (วัตถุประสงค์)', short: 'objective' },
  { key: 'message', label: 'Message (ข้อความ)', short: 'message' },
];

export const PRESET_FIELD_KEYS = new Set(EDITABLE_FIELDS.map((f) => f.key));

// แปลง YYYY-MM-DD (จาก date picker) <-> DD/MM/YYYY (วัน/เดือน/ปี)
export function isoToDMY(isoDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || '').trim());
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function dmyToIso(dmy) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(dmy || '').trim());
  if (!m) return '';
  const dd = m[1].padStart(2, '0');
  const mm = m[2].padStart(2, '0');
  const yyyy = Number(m[3]) > 2400 ? String(Number(m[3]) - 543) : m[3];
  return `${yyyy}-${mm}-${dd}`;
}

export function todayDMY() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Bangkok',
  }).formatToParts(new Date());
  const d = parts.find((p) => p.type === 'day')?.value || '';
  const m = parts.find((p) => p.type === 'month')?.value || '';
  const y = parts.find((p) => p.type === 'year')?.value || '';
  return `${d}/${m}/${y}`;
}

// เลข 13 หลักที่ Excel เก็บเป็นตัวเลขจะเสีย 0 ตัวหน้า
export const id13 = (v) => {
  const s = String(v || '').trim();
  return /^\d{12}$/.test(s) ? '0' + s : s;
};

export function normalizeRowData(raw = {}) {
  const corporateName = String(raw.corporateName || '').trim();
  const corporate_id = id13(raw.corporate_id);
  const hostName = String(raw.hostName || '').trim();
  const host_id = id13(raw.host_id);
  const senderName = String(raw.senderName || '').trim();

  const rawLinks = splitUrls(raw.link_url);
  const rawDomains = splitUrls(String(raw.link_domain || '').replace(/^"|"$/g, ''));

  const linkSource = rawLinks.length ? rawLinks : rawDomains;
  const links = [...new Set(linkSource.map(toFullUrl).filter(Boolean))];

  const domainSource = rawDomains.length ? rawDomains : links;
  const link_domain = formatLinkDomain(domainSource);

  const senderOffense = String(raw.senderOffense ?? '').trim() || FIXED.senderOffense;
  const registerDate = String(raw.registerDate || '').trim();
  const blockedDate = String(raw.blockedDate || '').trim();
  const cancelDate = String(raw.cancelDate || '').trim();
  const createdDate = String(raw.createdDate || '').trim();
  const lastModify = String(raw.lastModify || '').trim();
  const ownerTaxInfo = String(raw.ownerTaxInfo || '').trim() || FIXED.ownerTaxInfo;
  const objective = String(raw.objective || '').trim();
  const message = String(raw.message || '').trim();

  return {
    ...FIXED,
    corporateName,
    corporate_id,
    hostName,
    host_id,
    senderName,
    sender_id: corporate_id || senderName ? `TKV-${corporate_id}@${senderName}` : '',
    senderOffense,
    registerDate,
    blockedDate,
    cancelDate,
    createdDate,
    lastModify,
    link_domain,
    link_url: links.join(', '),
    links,
    ownerTaxInfo,
    objective,
    message,
  };
}

export function mapSourceToDraft(src, m) {
  const g = (k) => (m[k] ? src[m[k]] || '' : '');
  const normalized = normalizeRowData({
    corporateName: g('corporateName'),
    corporate_id: g('corporate_id'),
    hostName: g('hostName'),
    host_id: g('host_id'),
    senderName: g('senderName'),
    link_url: g('link_url'),
    link_domain: g('link_domain'),
    senderOffense: g('senderOffense'),
    registerDate: g('registerDate'),
    blockedDate: g('blockedDate'),
    cancelDate: g('cancelDate'),
    createdDate: g('createdDate'),
    lastModify: g('lastModify'),
    ownerTaxInfo: g('ownerTaxInfo'),
    objective: g('objective'),
    message: g('message'),
  });
  return {
    corporateName: normalized.corporateName,
    corporate_id: normalized.corporate_id,
    hostName: normalized.hostName,
    host_id: normalized.host_id,
    senderName: normalized.senderName,
    link_url: normalized.link_url,
    link_domain: normalized.link_domain,
    senderOffense: normalized.senderOffense,
    registerDate: normalized.registerDate,
    blockedDate: normalized.blockedDate,
    cancelDate: normalized.cancelDate,
    createdDate: normalized.createdDate,
    lastModify: normalized.lastModify,
    ownerTaxInfo: normalized.ownerTaxInfo,
    objective: normalized.objective,
    message: normalized.message,
  };
}

export function createEmptyDraft() {
  return {
    corporateName: '',
    corporate_id: '',
    hostName: '',
    host_id: '',
    senderName: '',
    link_url: '',
    link_domain: '"NULL"',
    senderOffense: 'N',
    registerDate: '',
    blockedDate: '',
    cancelDate: '',
    createdDate: '',
    lastModify: '',
    ownerTaxInfo: FIXED.ownerTaxInfo,
    objective: '',
    message: '',
  };
}
