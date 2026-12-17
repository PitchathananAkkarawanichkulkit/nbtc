import ExcelJS from 'exceljs';
import path from 'path';
import { selectRecords } from '@/lib/db';
import { formatLinkDomain, toFullUrl } from '@/lib/url';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FILES = {
  sender: 'Form_Sender_Name_To_NBTC.xlsx',
  url: 'Form_Check_URL_To_NBTC___NCSA.xlsx',
};

const THIN_BORDER = {
  top: { style: 'thin' },
  left: { style: 'thin' },
  right: { style: 'thin' },
  bottom: { style: 'thin' },
};

function buildFilename(baseName, scope, batches) {
  const stem = baseName.replace(/\.xlsx$/i, '');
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
  return baseName;
}

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const type = sp.get('type') === 'url' ? 'url' : 'sender';
  const scope = sp.get('scope') === 'latest' ? 'latest' : 'all';
  const batches = [
    ...sp.getAll('batch'),
    ...String(sp.get('batches') || '').split(','),
  ].map((s) => s.trim()).filter(Boolean);

  const tplWb = new ExcelJS.Workbook();
  await tplWb.xlsx.readFile(path.join(process.cwd(), 'templates', FILES[type]));
  const tplWs = tplWb.worksheets[0];
  const heads = [];
  tplWs.getRow(1).eachCell((c, i) => heads.push([i, c.text.trim()]));

  const sourceRows = selectRecords({ scope, batches });
  // ฟอร์ม URL: หนึ่งแถวต่อหนึ่ง URL โดยจัดรูปแบบเป็น Full URL (เติม https:// หากต้นทางไม่มี)
  // ฟอร์ม Sender Name: จัดรูปแบบ link_domain เป็น "a.com", "a.com, b.com" หรือ "NULL"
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
    // สร้างเวิร์กบุ๊กใหม่สะอาดจากหัวคอลัมน์และความกว้างของแม่แบบ เพื่อคงสีพื้นหลังหัวข้อ #356854 และฟอนต์ Tahoma 10 โดยไม่มีแถวว่างหรือ Table style เดิมรบกวน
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

  const filename = buildFilename(FILES[type], scope, batches);
  return new Response(await outWb.xlsx.writeBuffer(), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
