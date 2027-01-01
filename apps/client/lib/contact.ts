// 1:1 문의 받는 곳(SC-16). 배포 전에 정한다 — 2027-01-01 우영 결정: 그때까지 비워 둔다.
// 정하면 이 한 줄만 채우면 된다. [메일 쓰기]가 켜지고 주소가 보인다(공개 저장소·화면에 그대로 나간다)
export const CONTACT_EMAIL: string | null = null

// 제목·본문을 채우지 않는다 — 주소(URL)에 학생 글이 실리는 길을 만들지 않게(BR-514)
export function mailHref(email: string | null): string | null {
  return email === null ? null : `mailto:${email}`
}
