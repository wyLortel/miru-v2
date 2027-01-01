import { z } from 'zod'

// AI 출력의 모양만 본다. 번호가 진짜 보낸 조각인지·말이 괜찮은지는 guard(#139)의 일이다.
// 엄격한 구조화 출력은 모든 칸이 필수라 값이 없으면 ""·[]·null로 받는다(04_AI설계/02 4절).
// 학생 글이 들어갈 칸은 없다 — 칸 배정은 조각 번호뿐이고 원문은 서버가 복사한다(I8, DC-13)
const turn = z.strictObject({
  ack: z.string().max(60),
  question: z.string().min(2).max(110),
  target_slot: z.string().nullable(),
  slot_assignments: z
    .array(z.strictObject({ part: z.string().regex(/^[0-9]+\.[0-9]+$/), slot: z.string() }))
    .max(4),
  caution_item: z.string().nullable(),
})

// 부르는 길마다 한 줄. 관찰·검토·되묻기는 각 이슈(#142·#143·#144)가 더한다.
// 모양을 부르는 쪽이 넘기지 않고 여기서 고르므로 길과 모양이 어긋나지 않는다
export const OUTPUTS = {
  turn: {
    schema: turn,
    mock: {
      ack: '',
      question: '그때 어떤 일이 있었어요?',
      target_slot: null,
      slot_assignments: [],
      caution_item: null,
    } satisfies z.infer<typeof turn>,
  },
} as const

export type CallKind = keyof typeof OUTPUTS
export type OutputOf<K extends CallKind> = z.infer<(typeof OUTPUTS)[K]['schema']>
