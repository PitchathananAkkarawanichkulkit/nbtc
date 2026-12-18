import ExcelJS from 'exceljs';
import { Readable } from 'stream';
import { FIXED, normalizeRowData } from './schema.js';
import { toFullUrl } from './url.js';

export { FIXED, toFullUrl };

export const SOURCE = {
  corporateName: ['corporatename', 'ชื่อนิติบุคคล', 'ชื่อบริษัท', 'ชื่อองค์กร'],
  corporate_id: ['corporateid', 'เลขนิติบุคคล', 'เลขทะเบียนนิติบุคคล'],
  hostName: ['hostname', 'ชื่อโฮสต์'],
  host_id: ['hostid', 'เลขทะเบียนโฮสต์'],
  senderName: ['sendername', 'sender', 'ชื่อผู้ส่ง'],
  ownerTaxInfo: [
    'nametaxpayeridentificationnumberoftheindividualentityowningthesendername',
    'nametaxpayeridentificationnumber',
    'ownertaxinfo',
    'ownertaxid',
    'owner',
    'taxpayeridentificationnumber',
    'ชื่อเลขประจำตัวผู้เสียภาษี',
    'เจ้าของsendername',
  ],
  link_url: ['uniformresourcelocatorurl', 'uniformresourcelocator', 'linkurl', 'fullurl', 'url', 'link', 'ลิงก์url', 'ลิงก์', 'เว็บไซต์'],
  link_domain: ['domainname', 'linkdomain', 'domain', 'โดเมน'],
  senderOffense: ['senderoffense'],
  registerDate: ['registerdate', 'วันที่ลงทะเบียน'],
  blockedDate: ['blockeddate', 'วันที่ระงับ'],
  cancelDate: ['canceldate', 'วันที่ยกเลิก'],
  createdDate: ['createddate', 'วันที่สร้าง'],
  lastModify: ['lastmodify', 'วันที่แก้ไขล่าสุด'],
  objective: ['objective', 'objectives', 'purpose', 'usage', 'วัตถุประสงค์'],
  message: ['message', 'messages', 'msg', 'sms', 'smstext', 'content', 'ข้อความ', 'ตัวอย่างข้อความ'],
};
const norm = (s) => String(s).toLowerCase().replace(/[\s_\-\/().,:]+/g, '');

export async function readSource(file) {
  const buf = Buffer.from(await file.arrayBuffer());
  const wb = new ExcelJS.Workbook();
  let ws;
  if (/\.csv$/i.test(file.name)) ws = await wb.csv.read(Readable.from(buf), { map: (v) => v });
  else { await wb.xlsx.load(buf); ws = wb.worksheets[0]; }
  const headers = [];
  ws.getRow(1).eachCell((c, i) => headers.push({ i, name: c.text.replace(/^\uFEFF/, '').trim() }));
  const rows = [];
  ws.eachRow((r, n) => {
    if (n === 1) return;
    const o = Object.fromEntries(headers.map((h) => [h.name, r.getCell(h.i).text.trim()]));
    if (Object.values(o).some(Boolean)) rows.push(o);
  });
  return { headers: headers.map((h) => h.name), rows };
}

export const guess = (headers) => Object.fromEntries(Object.entries(SOURCE).map(([k, names]) =>
  [k, names.map((a) => headers.find((h) => norm(h) === norm(a))).find(Boolean) || '']));

export function mapRow(src, m) {
  const g = (k) => (m[k] ? src[m[k]] || '' : '');
  return normalizeRowData({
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
}
