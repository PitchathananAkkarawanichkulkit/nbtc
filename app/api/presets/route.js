import { addPresets, listPresets, removePreset } from '@/lib/db';
import { PRESET_FIELD_KEYS } from '@/lib/schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({ items: listPresets() });
}

export async function POST(req) {
  try {
    const body = await req.json();
    const rawItems = Array.isArray(body?.items)
      ? body.items
      : [{ field: body?.field, value: body?.value }];

    const validItems = rawItems
      .map((x) => ({ field: String(x?.field || '').trim(), value: String(x?.value || '').trim() }))
      .filter((x) => PRESET_FIELD_KEYS.has(x.field) && x.value);

    if (!validItems.length) {
      return Response.json({ error: 'กรุณาเลือกคอลัมน์และกรอกข้อมูลที่ต้องการบันทึก' }, { status: 400 });
    }

    const added = addPresets(validItems);
    return Response.json({ added, items: listPresets() });
  } catch (e) {
    return Response.json({ error: 'บันทึกค่าคอลัมน์ไม่สำเร็จ: ' + e.message }, { status: 400 });
  }
}

export function DELETE(req) {
  const sp = new URL(req.url).searchParams;
  removePreset(sp.get('id'), sp.get('field'));
  return Response.json({ ok: true, items: listPresets() });
}
