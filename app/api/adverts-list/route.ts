import { requireAuth, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { isOwnerLevel } from '@/lib/roles'
import { AREA_CONFIG } from '@/lib/areaPages'

// The adverts as one list: a row per channel (audio, photoshop, Facebook, TikTok, WhatsApp, YouTube, video) with its tasks and how they went in the last 30 days,
// and two coverage rows (items with an audio advert, items with a photo). Owner and Joe only.
const CHANNELS = ['audio', 'photoshop', 'facebook', 'tiktok', 'whatsapp', 'youtube', 'video']
export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  const me = String((session.user as { username?: string }).username ?? '').toLowerCase()
  if (!isOwnerLevel(session.user as never) && me !== 'joe') return success({ rows: [] })
  try {
    const from = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10)
    const AD = 'Adverts & marketing'
    const [tiles, laws, last, cov] = await Promise.all([
      sql`SELECT t.subcategory AS sub, COUNT(DISTINCT t.id)::int AS tiles,
            COUNT(e.id) FILTER (WHERE e.value <> 'Not done' AND e.day >= ${from})::int AS done,
            COUNT(e.id) FILTER (WHERE e.value = 'Not done' AND e.day >= ${from})::int AS not_done,
            MAX(e.recorded_at) FILTER (WHERE e.value <> 'Not done')::text AS last_done
          FROM daily_check_tiles t LEFT JOIN daily_check_events e ON e.tile_id = t.id WHERE t.category = ${AD} AND t.active IS NOT FALSE GROUP BY 1`,
      sql`SELECT subcategory AS sub, COUNT(*)::int AS n FROM page_laws WHERE status = 'live' AND category = ${AD} GROUP BY 1`,
      sql`SELECT DISTINCT ON (t.subcategory) t.subcategory AS sub, e.recorded_by AS by FROM daily_check_events e JOIN daily_check_tiles t ON t.id = e.tile_id
          WHERE t.category = ${AD} AND e.value <> 'Not done' ORDER BY t.subcategory, e.recorded_at DESC`,
      sql`SELECT (SELECT COUNT(*)::int FROM active_items) AS items,
            (SELECT COUNT(*)::int FROM active_items i JOIN item_audio_advert_status s ON s.item_id = i.id WHERE s.has_advert) AS audio,
            (SELECT COUNT(*)::int FROM active_items WHERE COALESCE(product_type, 'goods') <> 'service') AS goods,
            (SELECT COUNT(*)::int FROM active_items WHERE COALESCE(product_type, 'goods') <> 'service' AND image_url IS NOT NULL AND image_url <> '') AS photos`.catch(() => [{ items: 0, audio: 0, goods: 0, photos: 0 }]),
    ])
    const rows = CHANNELS.map(key => {
      const cfg = AREA_CONFIG[key], subs = cfg.subs
      const ts = (tiles as { sub: string; tiles: number; done: number; not_done: number; last_done: string | null }[]).filter(t => subs.includes(t.sub))
      const lastDone = ts.map(t => t.last_done).filter(Boolean).sort().pop() ?? null
      const by = (last as { sub: string; by: string }[]).filter(l => subs.includes(l.sub)).map(l => l.by)[0] ?? null
      return { key, label: cfg.label, icon: cfg.icon, kind: 'channel', laws: (laws as { sub: string; n: number }[]).filter(l => subs.includes(l.sub)).reduce((s, l) => s + l.n, 0),
        tiles: ts.reduce((s, t) => s + t.tiles, 0), done: ts.reduce((s, t) => s + t.done, 0), notDone: ts.reduce((s, t) => s + t.not_done, 0), lastDone: lastDone as string | null, lastBy: by as string | null, have: null as number | null, total: null as number | null }
    })
    const c = (cov as { items: number; audio: number; goods: number; photos: number }[])[0]
    rows.push({ key: 'audio_status', label: 'Item audio adverts', icon: '📋', kind: 'coverage', laws: 0, tiles: 0, done: 0, notDone: 0, lastDone: null, lastBy: null, have: c.audio, total: c.items })
    rows.push({ key: 'item_photos', label: 'Item photos', icon: '📷', kind: 'coverage', laws: 0, tiles: 0, done: 0, notDone: 0, lastDone: null, lastBy: null, have: c.photos, total: c.goods })
    return success({ rows })
  } catch (e) { return handleError('adverts-list GET', e) }
}
