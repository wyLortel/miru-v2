// 재료에 실린 학생 글이 어느 줄에서 왔나. 글이 아니라 번호라서 OpenAI로는 나가지 않는다
export interface TextSource {
  table: 'talk_messages' | 'slot_drafts'
  id: string
}

const idsOf = (sources: readonly TextSource[], table: TextSource['table']) => [
  ...new Set(sources.filter((s) => s.table === table).map((s) => s.id)),
]

// 재료를 만든 뒤에도 학생은 빼거나 넘기거나 대화를 지울 수 있다. 보내기 직전의 DB가 마지막 답이다.
// 돌아오지 않은 번호는 제외됐거나 지워졌거나 남의 글이다.
// 줄의 표시만으로는 모자란다: 넘기기는 지난 대화에서 온 초안에 표시를 안 남기고(#126 K4),
// 한 조각을 빼면 같은 말의 다른 조각에도 표시가 없다. 그래서 닫힌 칸과 원래 한마디까지 본다
// (talk/context.ts가 재료에서 빼는 규칙과 같다).
const ALIVE = `
  WITH sent_messages AS (SELECT value AS id FROM json_each(?1)),
  closed AS (
    SELECT slot_key FROM talk_slot_states
     WHERE user_id = ?3 AND closed_reason IS NOT NULL
       AND talk_id IN (SELECT talk_id FROM talk_messages WHERE id IN (SELECT id FROM sent_messages))
  ),
  gone_sources AS (
    SELECT m.id FROM talk_messages m
     WHERE m.id IN (
             SELECT id FROM sent_messages
             UNION
             SELECT source_message_id FROM slot_drafts WHERE id IN (SELECT value FROM json_each(?2))
           )
       AND (m.excluded_reason IS NOT NULL OR EXISTS (
             SELECT 1 FROM slot_drafts d
              WHERE d.source_message_id = m.id
                AND (d.excluded_reason IS NOT NULL OR d.slot_key IN (SELECT slot_key FROM closed))
           ))
  )
  SELECT id FROM talk_messages
   WHERE id IN (SELECT id FROM sent_messages) AND user_id = ?3
     AND id NOT IN (SELECT id FROM gone_sources)
  UNION ALL
  SELECT id FROM slot_drafts
   WHERE id IN (SELECT value FROM json_each(?2)) AND user_id = ?3
     AND excluded_reason IS NULL
     AND slot_key NOT IN (SELECT slot_key FROM closed)
     AND (source_message_id IS NULL OR source_message_id NOT IN (SELECT id FROM gone_sources))`

// 보낸 번호 가운데 지금도 AI에게 보여 줘도 되는 것. 답이 온 뒤의 검사(guard의 aliveNow)도 이것을 쓴다 —
// 보내기 전과 받은 뒤의 기준이 다르면 한쪽에서만 걸러지는 글이 생긴다
export async function aliveSources(
  db: D1Database,
  userId: string,
  sources: readonly TextSource[],
): Promise<Set<string>> {
  const { results } = await db
    .prepare(ALIVE)
    .bind(
      JSON.stringify(idsOf(sources, 'talk_messages')),
      JSON.stringify(idsOf(sources, 'slot_drafts')),
      userId,
    )
    .all<{ id: string }>()
  return new Set(results.map((r) => r.id))
}

export async function assertEligible(
  db: D1Database,
  userId: string,
  sources: readonly TextSource[],
): Promise<boolean> {
  const alive = await aliveSources(db, userId, sources)
  return sources.every((s) => alive.has(s.id))
}
