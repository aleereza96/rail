import type { PoolClient } from 'pg'

// Called inside the planning row lock. Empty dates also advance the cursor.
// Integer offsets operate on local dates, independent of server time zone and DST.
export async function generateSessions(db:PoolClient, today:string) {
  await db.query(`
    WITH ranges AS (
      SELECT o.*, greatest(effective_from, p.generated_through + 1) AS first_day,
             least($1::date, effective_until - 1) AS last_day
      FROM committed_obligations o CROSS JOIN planning p
      WHERE p.singleton AND (p.generated_through IS NULL OR p.generated_through < $1::date)
    )
    INSERT INTO sessions (constitution_id, obligation_id, scheduled_date)
    SELECT constitution_id, obligation_id, first_day + n
    FROM ranges
    CROSS JOIN LATERAL generate_series(0, last_day - first_day) AS days(n)
    WHERE weekdays @> to_jsonb(extract(dow FROM first_day + n)::integer)
    ON CONFLICT (constitution_id, obligation_id, scheduled_date) DO NOTHING
  `,[today])
  await db.query(`UPDATE planning SET generated_through = $1::date
    WHERE singleton AND (generated_through IS NULL OR generated_through < $1::date)`,[today])
}
