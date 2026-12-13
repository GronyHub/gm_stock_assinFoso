import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { isOwnerLevel } from '@/lib/roles'
import { NextRequest } from 'next/server'

export async function GET(req: NextRequest) {
  const { error } = await requireAuth()
  if (error) return error
  const { searchParams } = new URL(req.url)
  const year = searchParams.get('year')
  const month = searchParams.get('month')
  if (!year || !month) return badRequest('year and month required')

  try {
    const rows = await sql`
      SELECT id, staff_name, rota_date::text AS rota_date, sched_in, sched_out, is_off, role
      FROM staff_rota
      WHERE EXTRACT(YEAR FROM rota_date) = ${year}
        AND EXTRACT(MONTH FROM rota_date) = ${month}
      ORDER BY rota_date, staff_name
    `
    return success(rows)
  } catch (e) {
    return handleError('rota GET', e)
  }
}

export async function PUT(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner changes the rota.')   // staff may read the rota (the Team page) but never change it
  const { id, sched_in, sched_out, is_off, role } = await req.json()
  try {
    const row = await sql`
      UPDATE staff_rota SET sched_in=${sched_in||null}, sched_out=${sched_out||null},
        is_off=${is_off??false}, role=${role||null}
      WHERE id=${id}
      RETURNING id, staff_name, rota_date::text AS rota_date, sched_in, sched_out, is_off, role
    `
    return success(row[0])
  } catch (e) {
    return handleError('rota PUT', e)
  }
}
