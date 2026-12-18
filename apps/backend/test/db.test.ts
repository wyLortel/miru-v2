import { env } from 'cloudflare:workers'
import { sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createDb } from '../src/db'

describe('Database connection', () => {
  it('drizzle을 통해 d1에 접근 가능', async () => {
    const db = createDb(env.DB)

    const result = await db.get<{ ok: number }>(sql`SELECT 1 AS ok`)

    expect(result?.ok).toBe(1)
  })
})
