import { requireAuth, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { isOwnerLevel } from '@/lib/roles'
import { AREA_CONFIG } from '@/lib/areaPages'
import { NextRequest } from 'next/server'

// A Manage group as one list: a row per page of the group with its tasks and how they went in the last 30 days (?group=adverts or ?group=shop). Adverts adds two coverage rows
// (items with an audio advert, items with a photo). Owner and Joe only.
const GROUPS: Record<string, string[]> = {
  adverts: ['audio', 'photoshop', 'facebook', 'tiktok', 'whatsapp', 'youtube', 'video'],
  shop: ['opener', 'closer', 'cleanliness', 'arrangement', 'customer_display', 'repair_works', 'security_chk', 'unfortunate_events', 'quality_assurance', 'customer_service', 'equipment'],
}
type T = { id: number; category: string | null; sub: string | null; assignment: string | null; done: number; not_done: number; last_done: string | null; last_by: string | null }
export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  const me = String((session.user as { username?: string }).username ?? '').toLowerCase()
  if (!isOwnerLevel(session.user as never) && me !== 'joe') return success({ rows: [] })
  try {
    const group = req.nextUrl.searchParams.get('group') === 'shop' ? 'shop' : 'adverts'
    const from = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10)
    const [tiles, laws] = await Promise.all([
      sql`SELECT t.id, t.category, t.subcategory AS sub, t.assignment,
            COUNT(e.id) FILTER (WHERE e.value <> 'Not done' AND e.day >= ${from})::int AS done,
            COUNT(e.id) FILTER (WHERE e.value = 'Not done' AND e.day >= ${from})::int AS not_done,
            MAX(e.recorded_at) FILTER (WHERE e.value <> 'Not done')::text AS last_done,
            (ARRAY_AGG(e.recorded_by ORDER BY e.recorded_at DESC) FILTER (WHERE e.value <> 'Not done'))[1] AS last_by
          FROM daily_check_tiles t LEFT JOIN daily_check_events e ON e.tile_id = t.id WHERE t.active IS NOT FALSE GROUP BY t.id`,
      sql`SELECT category, subcategory AS sub, COUNT(*)::int AS n FROM page_laws WHERE status = 'live' GROUP BY 1, 2`,
    ])
    const rows = GROUPS[group].map(key => {
      const cfg = AREA_CONFIG[key]
      const mine = (tiles as T[]).filter(t => cfg.assign ? t.assignment === cfg.assign : (t.category != null && cfg.categories.includes(t.category) && t.sub != null && cfg.subs.includes(t.sub) && t.assignment !== 'opener' && t.assignment !== 'closer'))
      const lastDone = mine.map(t => t.last_done).filter(Boolean).sort().pop() ?? null
      const lastBy = lastDone ? mine.find(t => t.last_done === lastDone)?.last_by ?? null : null
      const lawN = (laws as { category: string | null; sub: string | null; n: number }[]).filter(l => l.category != null && cfg.categories.includes(l.category) && l.sub != null && cfg.subs.includes(l.sub)).reduce((s, l) => s + l.n, 0)
      return { key, label: cfg.label, icon: cfg.icon, kind: 'channel', laws: lawN, tiles: mine.length, done: mine.reduce((s, t) => s + t.done, 0), notDone: mine.reduce((s, t) => s + t.not_done, 0),
        lastDone: lastDone as string | null, lastBy: lastBy as string | null, have: null as number | null, total: null as number | null }
    })
    if (group === 'adverts') {
      const [c] = await sql`SELECT (SELECT COUNT(*)::int FROM active_items) AS items,
          (SELECT COUNT(*)::int FROM active_items i JOIN item_audio_advert_status s ON s.item_id = i.id WHERE s.has_advert) AS audio,
          (SELECT COUNT(*)::int FROM active_items WHERE COALESCE(product_type, 'goods') <> 'service') AS goods,
          (SELECT COUNT(*)::int FROM active_items WHERE COALESCE(product_type, 'goods') <> 'service' AND image_url IS NOT NULL AND image_url <> '') AS photos`.catch(() => [{ items: 0, audio: 0, goods: 0, photos: 0 }]) as { items: number; audio: number; goods: number; photos: number }[]
      rows.push({ key: 'audio_status', label: 'Item audio adverts', icon: '📋', kind: 'coverage', laws: 0, tiles: 0, done: 0, notDone: 0, lastDone: null, lastBy: null, have: c.audio, total: c.items })
      rows.push({ key: 'item_photos', label: 'Item photos', icon: '📷', kind: 'coverage', laws: 0, tiles: 0, done: 0, notDone: 0, lastDone: null, lastBy: null, have: c.photos, total: c.goods })
    }
    // The files behind the two coverage rows: items with a photo / audio advert, and the items still without one.
    let files: { id: number; name: string; photo: boolean; audio: boolean; url: string | null }[] = []
    if (group === 'adverts') {
      files = await sql`SELECT i.id, i.name, (i.image_url IS NOT NULL AND i.image_url <> '') AS photo, COALESCE(s.has_advert, false) AS audio, NULLIF(i.image_url, '') AS url
        FROM active_items i LEFT JOIN item_audio_advert_status s ON s.item_id = i.id WHERE COALESCE(i.product_type, 'goods') <> 'service'
        ORDER BY (i.image_url IS NOT NULL AND i.image_url <> '') DESC, COALESCE(s.has_advert, false) DESC, i.name LIMIT 300`.catch(() => []) as typeof files
    }
    return success({ rows, files })
  } catch (e) { return handleError('adverts-list GET', e) }
}
