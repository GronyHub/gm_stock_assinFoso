import { NextRequest } from 'next/server'
import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { once } from '@/lib/once'
import { actorKey } from '@/lib/clockState'
import { isOwnerLevel } from '@/lib/roles'
import { isManagerName } from '@/lib/signers'
import { saveFile, deleteFile } from '@/lib/fileStorage'
import { recordActivity } from '@/lib/logger'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { IMPERSONATE_COOKIE, IMPERSONATE_WRITE_COOKIE } from '@/lib/impersonate-cookie'

// The Advert files page (14 Dec 2026): the shop's finished advert files, kept on the server's disk so every staff member can play,
// view, download and send them. kind: audio | photo | video. The Photoshop masters stay on Google Drive: the page links to the
// Drive folders the owner lists (shop setting advert_drive_links).
// This route is left out of proxy.ts (its body limit cuts uploads off at 10 MB), so it makes the proxy's two write checks itself.
const ensure = once(async () => {
  await sql`CREATE TABLE IF NOT EXISTS advert_files (id SERIAL PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, pathname TEXT NOT NULL, content_type TEXT, size_bytes BIGINT, uploaded_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`.catch(() => {})
})
const MAX = 60 * 1024 * 1024
const KIND_OF = (f: File): 'audio' | 'photo' | 'video' | null => {
  const t = f.type, n = f.name.toLowerCase()
  if (t.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|amr)$/.test(n)) return 'audio'
  if (t.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic)$/.test(n)) return 'photo'
  if (t.startsWith('video/') || /\.(mp4|mov|webm|3gp|mkv)$/.test(n)) return 'video'
  return null
}
export const DEFAULT_DRIVE_LINKS = [
  { label: 'Advert 1 - Audio (for Roadside)', url: 'https://drive.google.com/drive/folders/1otDGAk2lMIH3IOVA7zcsUWOl6e4PT5wY' },
  { label: 'Advert 2 - Photo - Photoshop files', url: 'https://drive.google.com/drive/folders/1eLPGAakes_ZJdYSsk7pV-euA-m-Oo1f-' },
  { label: 'Advert 3 - WhatsApp & Town Pasting', url: 'https://drive.google.com/drive/folders/1le33Tiyn5rmVXwihYk_axp82udQnm3eA' },
  { label: 'Advert 4 - Cuttings', url: 'https://drive.google.com/drive/folders/1CZpA9aw6FCjKmSknQDnAObzLr6wCGzW5' },
]
const mayManage = (u: never) => isOwnerLevel(u) || isManagerName(actorKey(u))
function writeBlocked(req: NextRequest, user: unknown): string | null {
  if ((user as { role?: string } | undefined)?.role === 'children_manager') return 'Not available for this account'
  if (req.cookies.get(IMPERSONATE_COOKIE)?.value && !req.cookies.get(IMPERSONATE_WRITE_COOKIE)?.value) return 'View only: you are viewing as another person. Tap "Allow changes" on the amber bar to act as them.'
  return null
}

export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  if ((session.user as { role?: string }).role === 'children_manager') return success({ files: [], drive: [], canAdd: false, canDelete: false })
  try {
    await ensure()
    const rows = await sql`SELECT id, kind, name, pathname, content_type, size_bytes::float AS size, uploaded_by, created_at FROM advert_files ORDER BY created_at DESC, id DESC LIMIT 1000`
    return success({
      files: rows.map(r => ({ ...r, url: `/api/advert-files/media?p=${encodeURIComponent(String(r.pathname))}` })),
      drive: await getSetting('advert_drive_links', DEFAULT_DRIVE_LINKS),
      canAdd: mayManage(session.user as never), canDelete: isOwnerLevel(session.user as never),
    })
  } catch (e) { return handleError('advert-files GET', e) }
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  const blocked = writeBlocked(req, session.user); if (blocked) return badRequest(blocked)
  if (!mayManage(session.user as never)) return badRequest('Only Grony, Joe or Bino can add advert files.')
  try {
    await ensure()
    const form = await req.formData()
    const files = form.getAll('file').filter((f): f is File => typeof f !== 'string')
    if (!files.length) return badRequest('Choose a file.')
    const by = actorKey(session.user as never), saved: string[] = []
    for (const f of files) {
      const kind = KIND_OF(f)
      if (!kind) return badRequest(`${f.name} is not an audio, photo or video file.`)
      if (f.size > MAX) return badRequest(`${f.name} is too large (60 MB at most). Make a smaller copy first.`)
      const clean = f.name.replace(/[^a-zA-Z0-9._ -]/g, '_')
      const pathname = `advert-files/${kind}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${clean}`.slice(0, 220)
      await saveFile(pathname, f, f.type || undefined, { backup: f.size < 8 * 1024 * 1024 })
      await sql`INSERT INTO advert_files (kind, name, pathname, content_type, size_bytes, uploaded_by) VALUES (${kind}, ${clean.replace(/\.[^.]+$/, '')}, ${pathname}, ${f.type || null}, ${f.size}, ${by})`
      saved.push(clean)
    }
    void recordActivity(by, 'added advert file', saved.join(', ').slice(0, 200))
    return success({ ok: true, saved })
  } catch (e) { return handleError('advert-files POST', e) }
}

// PATCH { id, name } renames a file (named by the service it advertises); { drive: [{label, url}] } sets the Drive folder links (owner and Joe).
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  const blocked = writeBlocked(req, session.user); if (blocked) return badRequest(blocked)
  try {
    await ensure()
    const b = await req.json().catch(() => ({}))
    if (Array.isArray(b.drive)) {
      if (!isOwnerLevel(session.user as never)) return badRequest('Only Grony or Joe can change the Drive links.')
      const list = (b.drive as { label?: unknown; url?: unknown }[]).map(x => ({ label: String(x.label ?? '').trim().slice(0, 80), url: String(x.url ?? '').trim() })).filter(x => x.label && /^https:\/\/(drive|docs)\.google\.com\//.test(x.url)).slice(0, 20)
      await setSetting('advert_drive_links', list, actorKey(session.user as never))
      return success({ drive: list })
    }
    if (!mayManage(session.user as never)) return badRequest('Only Grony, Joe or Bino can rename advert files.')
    const name = String(b.name ?? '').trim().slice(0, 120)
    if (!Number(b.id) || name.length < 2) return badRequest('Write the new name.')
    await sql`UPDATE advert_files SET name = ${name} WHERE id = ${Number(b.id)}`
    return success({ ok: true })
  } catch (e) { return handleError('advert-files PATCH', e) }
}

export async function DELETE(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  const blocked = writeBlocked(req, session.user); if (blocked) return badRequest(blocked)
  if (!isOwnerLevel(session.user as never)) return badRequest('Only Grony or Joe can delete advert files.')
  try {
    await ensure()
    const [r] = await sql`DELETE FROM advert_files WHERE id = ${Number(req.nextUrl.searchParams.get('id'))} RETURNING pathname, name`
    if (r) { await deleteFile(String(r.pathname)); void recordActivity(actorKey(session.user as never), 'deleted advert file', String(r.name)) }
    return success({ ok: true })
  } catch (e) { return handleError('advert-files DELETE', e) }
}
