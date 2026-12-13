import { requireAuth, badRequest, notFound, success } from '@/lib/api'
import sql from '@/lib/db'
import { logActivity } from '@/lib/logger'
import { IMPERSONATE_COOKIE, IMPERSONATE_WRITE_COOKIE } from '@/lib/impersonate-cookie'
import { cookies } from 'next/headers'
import { NextRequest } from 'next/server'

// Always check the *real* identity here, since session.user.role/username
// reflect the impersonated target once a "view as" session is active.
function realIdentity(sessionUser: any): { role?: string; username: string } {
  if (!sessionUser) return { username: '' }
  if (sessionUser.impersonating) {
    return { role: sessionUser.realRole, username: (sessionUser.realUsername ?? '').toLowerCase() }
  }
  return { role: sessionUser.role, username: (sessionUser.username ?? sessionUser.name ?? '').toLowerCase() }
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  const { role, username: myUsername } = realIdentity(session?.user as any)
  const isOwnerLevel = role === 'owner' || myUsername === 'joe'
  if (!isOwnerLevel) return badRequest('Forbidden')

  const { username } = await req.json()
  if (!username) return badRequest('Missing username')

  const [target] = await sql`SELECT username, display_name FROM app_users WHERE LOWER(username) = LOWER(${username})`
  if (!target) return notFound()

  const store = await cookies()
  store.set(IMPERSONATE_COOKIE, target.username, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 8,
    secure: process.env.NODE_ENV === 'production',
  })

  store.delete(IMPERSONATE_WRITE_COOKIE)   // every view starts view-only
  await logActivity(myUsername, 'started viewing portal as', target.username)
  return success({ ok: true, username: target.username, display_name: target.display_name })
}

export async function DELETE() {
  const { session } = await requireAuth()
  const sessionUser = session?.user as any
  const store = await cookies()
  if (sessionUser?.impersonating) {
    await logActivity(sessionUser.realUsername ?? sessionUser.username, 'stopped viewing portal as', sessionUser.username)
  }
  store.delete(IMPERSONATE_COOKIE)
  store.delete(IMPERSONATE_WRITE_COOKIE)
  return success({ ok: true })
}

// GET -- is this "view as" session allowed to make changes? ({ write })
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  const store = await cookies()
  return success({ write: !!store.get(IMPERSONATE_WRITE_COOKIE)?.value })
}

// PATCH { write: true | false } -- while viewing as someone: allow changes as them (recorded as them), or go back to view-only. The request is the owner's, so the real identity is checked.
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  const su = session?.user as any
  if (!su?.impersonating) return badRequest('You are not viewing as anyone.')
  const real = realIdentity(su)
  if (!(real.role === 'owner' || real.username === 'joe')) return badRequest('Forbidden')
  const { write } = await req.json().catch(() => ({ write: false }))
  const store = await cookies()
  if (write) {
    store.set(IMPERSONATE_WRITE_COOKIE, '1', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 2, secure: process.env.NODE_ENV === 'production' })
    await logActivity(real.username, 'allowed changes while viewing as', su.username)
  } else store.delete(IMPERSONATE_WRITE_COOKIE)
  return success({ ok: true, write: !!write })
}
