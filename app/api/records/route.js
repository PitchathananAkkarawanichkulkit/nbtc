import { all, isDbAvailable, remove, storageHeaders, updateRecords } from '@/lib/db';
import { MANUAL_EXTRA_FIELDS } from '@/lib/schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_PATCH_KEYS = new Set([...MANUAL_EXTRA_FIELDS, 'ownerTaxInfo', 'objective', 'message']);

export const GET = () => {
  const headers = storageHeaders();
  if (!isDbAvailable()) return Response.json([], { headers });
  return Response.json(all(), { headers });
};

export async function PATCH(req) {
  const headers = storageHeaders();
  if (!isDbAvailable()) {
    return Response.json({ ok: true, mode: 'browser', updated: 0 }, { headers });
  }
  try {
    const body = await req.json();
    const rawUpdates = Array.isArray(body?.updates)
      ? body.updates
      : body?.id
        ? [{ id: body.id, patch: body.patch }]
        : [];

    const cleanUpdates = rawUpdates
      .map((u) => {
        const patch = {};
        if (u?.patch && typeof u.patch === 'object') {
          for (const [k, v] of Object.entries(u.patch)) {
            if (ALLOWED_PATCH_KEYS.has(k)) {
              patch[k] = String(v ?? '').trim();
            }
          }
        }
        return { id: u?.id, patch };
      })
      .filter((u) => u.id && Object.keys(u.patch).length > 0);

    if (!cleanUpdates.length) {
      return Response.json({ error: 'ไม่มีข้อมูลที่ต้องการอัปเดต' }, { status: 400, headers });
    }
    const updated = updateRecords(cleanUpdates);
    return Response.json({ ok: true, updated }, { headers });
  } catch (e) {
    return Response.json({ error: 'อัปเดตข้อมูลไม่สำเร็จ: ' + e.message }, { status: 400, headers });
  }
}

export const DELETE = (req) => {
  const headers = storageHeaders();
  if (isDbAvailable()) {
    remove(new URL(req.url).searchParams.get('id'));
  }
  return Response.json({ ok: true }, { headers });
};
