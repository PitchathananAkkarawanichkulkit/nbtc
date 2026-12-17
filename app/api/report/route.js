import { all } from '@/lib/db';
import { buildReport } from '@/lib/report';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(req) {
  try {
    const sp = new URL(req.url).searchParams;
    const filters = {
      scope: sp.get('scope') || 'all',
      batch: sp.get('batch') || '',
      batches: [...sp.getAll('batch'), ...String(sp.get('batches') || '').split(',')].map((s) => s.trim()).filter(Boolean),
      corporate: sp.get('corporate') || '',
      host: sp.get('host') || '',
      date: sp.get('date') || '',
      status: sp.get('status') || '',
      hasUrl: sp.get('hasUrl') || '',
      q: sp.get('q') || '',
    };
    const report = buildReport(all(), filters);
    return Response.json(report);
  } catch (e) {
    return Response.json({ error: e.message || 'ไม่สามารถสร้างรายงานได้' }, { status: 500 });
  }
}
