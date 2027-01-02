// 재료에 실린 학생 글이 어느 줄에서 왔나. 글이 아니라 번호라서 OpenAI로는 나가지 않는다
export interface TextSource {
  table: 'talk_messages' | 'slot_drafts'
  id: string
}

const idsOf = (sources: readonly TextSource[], table: TextSource['table']) => [
  ...new Set(sources.filter((s) => s.table === table).map((s) => s.id)),
]

// 재료를 만든 뒤에도 학생은 빼거나 넘기거나 대화를 지울 수 있다. 보내기 직전의 DB가 마지막 답이다.
// 살아 있는 줄 수가 번호 수와 다르면 그중 하나가 제외됐거나 지워졌거나 남의 글이다.
export async function assertEligible(
  db: D1Database,
  userId: string,
  sources: readonly TextSource[],
): Promise<boolean> {
  const messages = idsOf(sources, 'talk_messages')
  const drafts = idsOf(sources, 'slot_drafts')
  const row = await db
    .prepare(
      `SELECT
         (SELECT count(*) FROM talk_messages
           WHERE id IN (SELECT value FROM json_each(?1)) AND user_id = ?3 AND excluded_reason IS NULL
         ) AS messages,
         (SELECT count(*) FROM slot_drafts
           WHERE id IN (SELECT value FROM json_each(?2)) AND user_id = ?3 AND excluded_reason IS NULL
         ) AS drafts`,
    )
    .bind(JSON.stringify(messages), JSON.stringify(drafts), userId)
    .first<{ messages: number; drafts: number }>()
  return row?.messages === messages.length && row.drafts === drafts.length
}
