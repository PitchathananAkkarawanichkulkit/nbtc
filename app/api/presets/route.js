import { addPresets, isDbAvailable, listPresets, removePreset, storageHeaders } from '@/lib/db';
import { PRESET_FIELD_KEYS } from '@/lib/schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  const headers = storageHeaders();
  if (!isDbAvailable()) {
    return Response.json({ items: [], mode: 'browser' }, { headers });
  }
  return Response.json({ items: listPresets(), mode: 'sqlite' }, { headers });
}

export async function POST(req) {
  const headers = storageHeaders();
  try {
    const body = await req.json();
    const rawItems = Array.isArray(body?.items)
      ? body.items
      : [{ field: body?.field, value: body?.value }];

    const validItems = rawItems
      .map((x) => ({ field: String(x?.field || '').trim(), value: String(x?.value || '').trim() }))
      .filter((x) => PRESET_FIELD_KEYS.has(x.field) && x.value);

    if (!validItems.length) {
      return Response.json({ error: 'กรุณาเลือกคอลัมน์และกรอกข้อมูลที่ต้องการบันทึก' }, { status: 400, headers });
    }

    if (!isDbAvailable()) {
      return Response.json({ added: validItems.length, mode: 'browser', items: [] }, { headers });
    }

    const added = addPresets(validItems);
    return Response.json({ added, mode: 'sqlite', items: listPresets() }, { headers });
  } catch (e) {
    return Response.json({ error: 'บันทึกค่าคอลัมน์ไม่สำเร็จ: ' + e.message }, { status: 400, headers });
  }
}

export function DELETE(req) {
  const headers = storageHeaders();
  if (!isDbAvailable()) {
    return Response.json({ ok: true, mode: 'browser', items: [] }, { headers });
  }
  const sp = new URL(req.url).searchParams;
  removePreset(sp.get('id'), sp.get('field'));
  return Response.json({ ok: true, mode: 'sqlite', items: listPresets() }, { headers });
}
