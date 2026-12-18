import ExcelJS from 'exceljs';
import path from 'path';
import { isDbAvailable, selectRecords } from '@/lib/db';
import { generateLegalWorkbookBuffer, LEGAL_TEMPLATE_FILE } from '@/lib/legalExport';
import { formatLinkDomain, toFullUrl } from '@/lib/url';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FILES = {
  sender: 'Form_Sender_Name_To_NBTC.xlsx',
  url: 'Form_Check_URL_To_NBTC___NCSA.xlsx',
  legal: LEGAL_TEMPLATE_FILE,
};

const THIN_BORDER = {
  top: { style: 'thin' },
  left: { style: 'thin' },
  right: { style: 'thin' },
  bottom: { style: 'thin' },
};

function parseType(val) {
  if (val === 'url') return 'url';
  if (val === 'legal') return 'legal';
  return 'sender';
}

function parseLegalTable(val) {
  if (val === 'table1' || val === 'table2' || val === 'auto') return val;
  return 'both';
}

function buildFilename(baseName, scope, batches) {
  const safeBase = baseName.replace(/\s+/g, '_');
  const stem = safeBase.replace(/\.xlsx$/i, '');
  if (batches.length === 1) {
    const safeTag = batches[0].slice(0, 16).replace(/[^0-9A-Za-z_-]/g, '-');
    return `${stem}_${safeTag}.xlsx`;
  }
  if (batches.length > 1) {
    return `${stem}_${batches.length}batches.xlsx`;
  }
  if (scope === 'latest') {
    return `${stem}_latest.xlsx`;
  }
  return safeBase;
}

function filterRowsByScope(allRows, scope, batches) {
  if (batches.length > 0) {
    const set = new Set(batches);
    return allRows.filter((r) => set.has(r.imported_at));
  }
  if (scope === 'latest') {
    const latest = allRows.reduce((max, r) => (r.imported_at && r.imported_at > max ? r.imported_at : max), '');
    return latest ? allRows.filter((r) => r.imported_at === latest) : allRows;
  }
  return allRows;
}

async function createExportResponse({ type, scope, batches, sourceRows, legalTable = 'both' }) {
  const filename = buildFilename(FILES[type], scope, batches);

  // แบบฟอร์ม Legal (AWN): แก้ไข OOXML ระดับ ZIP โดยคงรูปแบบเดิม 100% ไม่ขยับออกด้านข้าง ขยับลงอย่างเดียว
  if (type === 'legal') {
    const buffer = await generateLegalWorkbookBuffer(sourceRows, { legalTable });
    return new Response(buffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  }

  const tplWb = new ExcelJS.Workbook();
  await tplWb.xlsx.readFile(path.join(process.cwd(), 'templates', FILES[type]));
  const tplWs = tplWb.worksheets[0];
  const heads = [];
  tplWs.getRow(1).eachCell((c, i) => heads.push([i, c.text.trim()]));

  const rows = type === 'url'
    ? sourceRows.flatMap((r) => {
      const fullLinks = [...new Set((Array.isArray(r.links) ? r.links : []).map(toFullUrl).filter(Boolean))];
      return fullLinks.map((u) => ({ ...r, link_url: u }));
    })
    : sourceRows.map((r) => ({
      ...r,
      link_domain: formatLinkDomain(r.link_domain || r.links),
    }));

  let outWb = tplWb;

  if (type === 'sender') {
    outWb = new ExcelJS.Workbook();
    const ws = outWb.addWorksheet(tplWs.name || 'Sheet1');
    heads.forEach(([i]) => {
      const w = tplWs.getColumn(i).width;
      if (w) ws.getColumn(i).width = w;
    });

    const headerRow = ws.getRow(1);
    headerRow.height = tplWs.getRow(1).height || 30;
    heads.forEach(([i, h]) => {
      const cell = headerRow.getCell(i);
      cell.numFmt = '@';
      cell.value = h;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF356854' } };
      cell.font = { name: 'Tahoma', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = THIN_BORDER;
    });

    rows.forEach((r, n) => {
      const row = ws.getRow(n + 2);
      const stripeArgb = n % 2 === 0 ? 'FFFFFFFF' : 'FFF6F8F9';
      heads.forEach(([i, h]) => {
        const cell = row.getCell(i);
        cell.numFmt = '@';
        cell.value = r[h] || null;
        cell.font = { name: 'Tahoma', size: 10, color: { argb: 'FF000000' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: stripeArgb } };
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
        cell.border = THIN_BORDER;
      });
    });
  } else {
    // คงสีพื้นหลังหัวข้อเดิมของไฟล์แม่แบบ (#DB6C3F) และปรับเฉพาะฟอนต์เป็น Tahoma ขนาด 10
    const headerRow = tplWs.getRow(1);
    heads.forEach(([i]) => {
      const cell = headerRow.getCell(i);
      cell.font = { ...(cell.font || {}), name: 'Tahoma', size: 10 };
    });

    rows.forEach((r, n) => {
      const row = tplWs.getRow(n + 2);
      heads.forEach(([i, h]) => {
        const cell = row.getCell(i);
        cell.numFmt = '@';
        cell.value = r[h] || null;
        cell.font = { name: 'Tahoma', size: 10, color: { argb: 'FF000000' } };
      });
    });
  }

  return new Response(await outWb.xlsx.writeBuffer(), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const type = parseType(sp.get('type'));
  const scope = sp.get('scope') === 'latest' ? 'latest' : 'all';
  const legalTable = parseLegalTable(sp.get('legalTable'));
  const batches = [
    ...sp.getAll('batch'),
    ...String(sp.get('batches') || '').split(','),
  ].map((s) => s.trim()).filter(Boolean);

  const sourceRows = isDbAvailable() ? selectRecords({ scope, batches }) : [];
  return createExportResponse({ type, scope, batches, sourceRows, legalTable });
}

export async function POST(req) {
  try {
    const body = await req.json();
    const type = parseType(body?.type);
    const scope = body?.scope === 'latest' ? 'latest' : 'all';
    const legalTable = parseLegalTable(body?.legalTable);
    const batches = (Array.isArray(body?.batches) ? body.batches : [])
      .map((s) => String(s || '').trim())
      .filter(Boolean);
    const inputRows = Array.isArray(body?.rows) ? body.rows : [];
    const sourceRows = filterRowsByScope(inputRows, scope, batches);
    return createExportResponse({ type, scope, batches, sourceRows, legalTable });
  } catch (e) {
    return Response.json({ error: 'ส่งออกไฟล์ไม่สำเร็จ: ' + e.message }, { status: 400 });
  }
}
