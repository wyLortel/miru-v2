// 버튼 안 "G" 동그라미 — 시안 app.css .g-mark. 글자 뜻은 버튼 글이 말하므로 장식
export function GoogleMark() {
  return (
    <span
      aria-hidden="true"
      className="grid size-5 flex-none place-items-center rounded-full bg-background text-fs-12 font-extrabold text-primary-700"
    >
      G
    </span>
  )
}
