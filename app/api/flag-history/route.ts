import { requireAuth, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { NextRequest } from 'next/server'

// A flag's last 14 days: how many rows were open at the end of each day (see lib/flagCounts.ts). A fall from one day to the next is what was fixed.
export async function GET(req: NextRequest) {
  const { error } = await requireAuth()
  if (error) return error
  const key = req.nextUrl.searchParams.get('key') ?? ''
  try {
    const rows = await sql`SELECT day, open_n FROM flag_daily_open WHERE flag_key = ${key} AND day >= (CURRENT_DATE - 13)::text ORDER BY day` as unknown as { day: string; open_n: number }[]
    return success({ days: rows })
  } catch (e) { return handleError('flag-history GET', e) }
}
