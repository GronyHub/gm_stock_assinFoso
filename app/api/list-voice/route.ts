import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { saveFile, deleteFile } from '@/lib/fileStorage'
import { NextRequest } from 'next/server'

// A page's voice instructions: the owner records a short note in "Customise this page", and every user can play it with the Play button on that page.
// GET -> { notes: { [listKey]: { url, by, at } } }.  POST (multipart: key, file) records or replaces one.  DELETE ?key= removes it.
type Note = { pathname: string; by: string; at: string }
const MAX = 20 * 1024 * 1024
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try {
    const all = await getSetting<Record<string, Note>>('list_voice', {})
    const notes: Record<string, { url: string; by: string; at: string }> = {}
    for (const [k, n] of Object.entries(all)) notes[k] = { url: `/api/audio-files/media?p=${encodeURIComponent(n.pathname)}`, by: n.by, at: n.at }
    return success({ notes })
  } catch (e) { return handleError('list-voice GET', e) }
}
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner records the page instructions.')
  try {
    const form = await req.formData()
    const key = String(form.get('key') ?? '').slice(0, 80)
    const f = form.get('file')
    if (!key || !f || typeof f === 'string') return badRequest('Record something first.')
    if (f.size > MAX) return badRequest('That recording is too long (20 MB at most).')
    if (f.size < 500) return badRequest('The recording is empty. Hold on a little longer and try again.')
    const all = await getSetting<Record<string, Note>>('list_voice', {})
    const pathname = `audio/pagevoice-${key.replace(/[^a-zA-Z0-9_-]/g, '_')}-${Date.now()}.${/wav/.test(f.type) ? 'wav' : /mp4|aac/.test(f.type) ? 'm4a' : /ogg/.test(f.type) ? 'ogg' : 'webm'}`.slice(0, 200)
    await saveFile(pathname, f, f.type || 'audio/webm', { backup: false })
    if (all[key]) await deleteFile(all[key].pathname).catch(() => {})
    all[key] = { pathname, by: actorKey(session.user as never), at: new Date().toISOString() }
    await setSetting('list_voice', all, actorKey(session.user as never))
    return success({ ok: true })
  } catch (e) { return handleError('list-voice POST', e) }
}
export async function DELETE(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner removes the page instructions.')
  try {
    const key = req.nextUrl.searchParams.get('key') ?? ''
    const all = await getSetting<Record<string, Note>>('list_voice', {})
    if (all[key]) { await deleteFile(all[key].pathname).catch(() => {}); delete all[key]; await setSetting('list_voice', all, actorKey(session.user as never)) }
    return success({ ok: true })
  } catch (e) { return handleError('list-voice DELETE', e) }
}
