import { readSource, guess, mapRow } from '@/lib/map';
import { normalizeRowData } from '@/lib/schema';
import { insert } from '@/lib/db';

export const runtime = 'nodejs';

export async function POST(req) {
  try {
    const contentType = req.headers.get('content-type') || '';

    // บันทึกจากตารางตรวจสอบและแก้ไขก่อนยืนยัน (JSON rows)
    if (contentType.includes('application/json')) {
      const body = await req.json();
      const inputRows = Array.isArray(body?.rows) ? body.rows : [];
      const normalized = inputRows
        .map((r) => normalizeRowData(r))
        .filter((r) => r.corporateName || r.corporate_id || r.hostName || r.host_id || r.senderName || r.link_url || r.links.length > 0 || r.message);

      if (!normalized.length) {
        return Response.json({ error: 'ไม่มีข้อมูลสำหรับบันทึก กรุณากรอกอย่างน้อย 1 รายการ' }, { status: 400 });
      }
      insert(normalized);
      return Response.json({ saved: normalized.length });
    }

    // อ่านไฟล์นำเข้า (.xlsx / .csv)
    const form = await req.formData();
    const file = form.get('file');
    if (!file) return Response.json({ error: 'ไม่พบไฟล์ที่อัปโหลด' }, { status: 400 });

    const { headers, rows } = await readSource(file);
    const raw = form.get('mapping');
    if (!raw) {
      return Response.json({ headers, count: rows.length, mapping: guess(headers), rawRows: rows });
    }
    const mapping = JSON.parse(raw);
    insert(rows.map((r) => mapRow(r, mapping)));
    return Response.json({ saved: rows.length });
  } catch (e) {
    return Response.json({ error: 'อ่านไฟล์หรือบันทึกข้อมูลไม่ได้: ' + e.message }, { status: 400 });
  }
}
