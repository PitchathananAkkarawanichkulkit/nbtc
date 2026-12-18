import { readSource, guess, mapRow } from '@/lib/map';
import { normalizeRowData } from '@/lib/schema';
import { insert, isDbAvailable, storageHeaders } from '@/lib/db';

export const runtime = 'nodejs';

export async function POST(req) {
  const headers = storageHeaders();
  try {
    const contentType = req.headers.get('content-type') || '';

    // บันทึกจากตารางตรวจสอบและแก้ไขก่อนยืนยัน (JSON rows)
    if (contentType.includes('application/json')) {
      const body = await req.json();
      const inputRows = Array.isArray(body?.rows) ? body.rows : [];
      const normalized = inputRows
        .map((r) => normalizeRowData(r))
        .filter((r) => r.corporateName || r.corporate_id || r.hostName || r.host_id || r.senderName || r.link_url || r.links.length > 0 || r.ownerTaxInfo || r.objective || r.message);

      if (!normalized.length) {
        return Response.json({ error: 'ไม่มีข้อมูลสำหรับบันทึก กรุณากรอกอย่างน้อย 1 รายการ' }, { status: 400, headers });
      }
      if (!isDbAvailable()) {
        return Response.json({ saved: normalized.length, mode: 'browser', rows: normalized }, { headers });
      }
      insert(normalized);
      return Response.json({ saved: normalized.length, mode: 'sqlite' }, { headers });
    }

    // อ่านไฟล์นำเข้า (.xlsx / .csv) — ทำงานในหน่วยความจำ 100% ใช้ได้บน Vercel
    const form = await req.formData();
    const file = form.get('file');
    if (!file) return Response.json({ error: 'ไม่พบไฟล์ที่อัปโหลด' }, { status: 400, headers });

    const { headers: fileHeaders, rows } = await readSource(file);
    const raw = form.get('mapping');
    if (!raw) {
      return Response.json({ headers: fileHeaders, count: rows.length, mapping: guess(fileHeaders), rawRows: rows }, { headers });
    }
    const mapping = JSON.parse(raw);
    const mapped = rows.map((r) => mapRow(r, mapping));
    if (!isDbAvailable()) {
      return Response.json({ saved: mapped.length, mode: 'browser', rows: mapped }, { headers });
    }
    insert(mapped);
    return Response.json({ saved: mapped.length, mode: 'sqlite' }, { headers });
  } catch (e) {
    return Response.json({ error: 'อ่านไฟล์หรือบันทึกข้อมูลไม่ได้: ' + e.message }, { status: 400, headers });
  }
}
