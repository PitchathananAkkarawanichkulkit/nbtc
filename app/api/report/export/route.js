import ExcelJS from 'exceljs';
import { all, isDbAvailable } from '@/lib/db';
import { buildReport, toThaiDate } from '@/lib/report';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function styleHeader(ws) {
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14466B' } };
  row.alignment = { vertical: 'middle' };
  row.height = 24;
}

function forceTextColumns(ws, colIndexes) {
  ws.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    for (const idx of colIndexes) {
      const cell = row.getCell(idx);
      cell.numFmt = '@';
    }
  });
}

async function createReportExportResponse(sourceRows, filters) {
  const batchesParam = Array.isArray(filters.batches) ? filters.batches : [];
  const report = buildReport(sourceRows, filters);
  const { summary } = report;
  const scopeLabel = batchesParam.length > 1
    ? `เลือกเฉพาะ ${batchesParam.length} รอบนำเข้า`
    : batchesParam.length === 1
      ? `เฉพาะรอบนำเข้า (${batchesParam[0]})`
      : filters.scope === 'latest'
        ? 'เฉพาะรอบที่นำเข้าล่าสุด'
        : 'ทั้งหมดในระบบ';

  const wb = new ExcelJS.Workbook();
  wb.created = new Date();

  const wsOverview = wb.addWorksheet('ภาพรวม');
  wsOverview.columns = [
    { header: 'หัวข้อรายงาน', key: 'metric', width: 38 },
    { header: 'จำนวน / ค่า', key: 'value', width: 22 },
    { header: 'หมายเหตุ', key: 'note', width: 36 },
  ];
  styleHeader(wsOverview);
  wsOverview.addRows([
    { metric: 'วันที่สร้างรายงาน', value: toThaiDate(report.generatedAt), note: 'เวลาประเทศไทย (ICT)' },
    { metric: 'ขอบเขตข้อมูลที่ส่งออก', value: scopeLabel, note: '' },
    { metric: 'รายการ Sender Name ทั้งหมด (ตามตัวกรอง)', value: summary.total, note: `จากทั้งหมดในฐานข้อมูล ${report.totalInDb} รายการ` },
    { metric: 'ผ่านเกณฑ์พร้อมส่ง กสทช.', value: summary.valid, note: `${summary.readinessPct}%` },
    { metric: 'รายการที่ต้องตรวจสอบ', value: summary.invalid, note: summary.invalid > 0 ? 'ดูรายละเอียดที่แท็บ รายการต้องตรวจสอบ' : 'ไม่พบข้อผิดพลาด' },
    { metric: 'จำนวนนิติบุคคล (Corporate)', value: summary.uniqueCorporates, note: '' },
    { metric: 'จำนวนโฮสต์ (Host)', value: summary.uniqueHosts, note: '' },
    { metric: 'จำนวน URL ทั้งหมด', value: summary.totalUrls, note: `โดเมนไม่ซ้ำ ${summary.uniqueDomains} โดเมน` },
    { metric: 'Sender ที่มีลิงก์ URL', value: summary.withUrl, note: '' },
    { metric: 'Sender ที่ไม่มีลิงก์ URL', value: summary.withoutUrl, note: '' },
    { metric: 'ปัญหา: senderName ซ้ำ', value: summary.duplicateCount, note: 'ตรวจสอบแบบแยกตัวพิมพ์เล็ก/ใหญ่' },
    { metric: 'ปัญหา: ข้อมูลบังคับไม่ครบ', value: summary.missingRequiredCount, note: 'corporateName, corporate_id, senderName' },
    { metric: 'ปัญหา: corporate_id ไม่ใช่ 13 หลัก', value: summary.invalidIdCount, note: '' },
  ]);

  const wsCorp = wb.addWorksheet('แยกตามนิติบุคคล');
  wsCorp.columns = [
    { header: 'เลขนิติบุคคล (corporate_id)', key: 'corporate_id', width: 24 },
    { header: 'ชื่อนิติบุคคล (corporateName)', key: 'corporateName', width: 38 },
    { header: 'Sender ทั้งหมด', key: 'total', width: 16 },
    { header: 'ผ่าน', key: 'valid', width: 12 },
    { header: 'ต้องตรวจสอบ', key: 'invalid', width: 15 },
    { header: 'ความพร้อม (%)', key: 'readinessPct', width: 16 },
    { header: 'จำนวนโฮสต์', key: 'hostsCount', width: 14 },
    { header: 'จำนวน URL', key: 'urls', width: 14 },
    { header: 'โดเมนไม่ซ้ำ', key: 'domainsCount', width: 14 },
  ];
  styleHeader(wsCorp);
  report.byCorporate.forEach((c) => wsCorp.addRow(c));
  forceTextColumns(wsCorp, [1]);

  const wsHost = wb.addWorksheet('แยกตามโฮสต์');
  wsHost.columns = [
    { header: 'เลขทะเบียนโฮสต์ (host_id)', key: 'host_id', width: 24 },
    { header: 'ชื่อโฮสต์ (hostName)', key: 'hostName', width: 38 },
    { header: 'Sender ทั้งหมด', key: 'total', width: 16 },
    { header: 'ผ่าน', key: 'valid', width: 12 },
    { header: 'ต้องตรวจสอบ', key: 'invalid', width: 15 },
    { header: 'ความพร้อม (%)', key: 'readinessPct', width: 16 },
    { header: 'จำนวนนิติบุคคล', key: 'corporatesCount', width: 16 },
    { header: 'จำนวน URL', key: 'urls', width: 14 },
    { header: 'โดเมนไม่ซ้ำ', key: 'domainsCount', width: 14 },
  ];
  styleHeader(wsHost);
  report.byHost.forEach((h) => wsHost.addRow(h));
  forceTextColumns(wsHost, [1]);

  const wsDomain = wb.addWorksheet('รายการโดเมน');
  wsDomain.columns = [
    { header: 'โดเมน (Domain)', key: 'domain', width: 32 },
    { header: 'จำนวน Sender ที่ใช้', key: 'senderCount', width: 20 },
    { header: 'จำนวน URL', key: 'urlCount', width: 14 },
    { header: 'รายชื่อ Sender', key: 'sendersText', width: 36 },
    { header: 'นิติบุคคล', key: 'corporatesText', width: 36 },
  ];
  styleHeader(wsDomain);
  report.byDomain.forEach((d) =>
    wsDomain.addRow({
      domain: d.domain,
      senderCount: d.senderCount,
      urlCount: d.urlCount,
      sendersText: d.senders.join(', '),
      corporatesText: d.corporates.join(', '),
    })
  );

  const wsIssues = wb.addWorksheet('รายการต้องตรวจสอบ');
  wsIssues.columns = [
    { header: 'ID', key: 'id', width: 10 },
    { header: 'Sender Name', key: 'senderName', width: 22 },
    { header: 'ชื่อนิติบุคคล', key: 'corporateName', width: 34 },
    { header: 'เลขนิติบุคคล', key: 'corporate_id', width: 20 },
    { header: 'ชื่อโฮสต์', key: 'hostName', width: 34 },
    { header: 'ปัญหาที่พบ', key: 'problemText', width: 36 },
    { header: 'วันที่นำเข้า', key: 'importDate', width: 16 },
  ];
  styleHeader(wsIssues);
  report.issues.forEach((item) => wsIssues.addRow(item));
  forceTextColumns(wsIssues, [4]);

  const dateTag = toThaiDate(report.generatedAt);
  const scopeSuffix = batchesParam.length > 1
    ? `_${batchesParam.length}batches`
    : batchesParam.length === 1
      ? '_batch'
      : filters.scope === 'latest'
        ? '_latest'
        : '';
  const buffer = await wb.xlsx.writeBuffer();
  return new Response(buffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="NBTC_Summary_Report_${dateTag}${scopeSuffix}.xlsx"`,
    },
  });
}

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const batchesParam = [...sp.getAll('batch'), ...String(sp.get('batches') || '').split(',')].map((s) => s.trim()).filter(Boolean);
  const filters = {
    scope: sp.get('scope') || 'all',
    batch: sp.get('batch') || '',
    batches: batchesParam,
    corporate: sp.get('corporate') || '',
    host: sp.get('host') || '',
    date: sp.get('date') || '',
    status: sp.get('status') || '',
    hasUrl: sp.get('hasUrl') || '',
    q: sp.get('q') || '',
  };
  const sourceRows = isDbAvailable() ? all() : [];
  return createReportExportResponse(sourceRows, filters);
}

export async function POST(req) {
  try {
    const body = await req.json();
    const sourceRows = Array.isArray(body?.rows) ? body.rows : [];
    const f = body?.filters || {};
    const batchesParam = Array.isArray(f.batches)
      ? f.batches.map((s) => String(s || '').trim()).filter(Boolean)
      : f.batch
        ? [String(f.batch).trim()]
        : [];
    const filters = {
      scope: f.scope || 'all',
      batch: f.batch || '',
      batches: batchesParam,
      corporate: f.corporate || '',
      host: f.host || '',
      date: f.date || '',
      status: f.status || '',
      hasUrl: f.hasUrl || '',
      q: f.q || '',
    };
    return createReportExportResponse(sourceRows, filters);
  } catch (e) {
    return Response.json({ error: 'ส่งออกรายงานไม่สำเร็จ: ' + e.message }, { status: 400 });
  }
}
