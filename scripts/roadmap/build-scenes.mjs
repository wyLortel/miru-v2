#!/usr/bin/env node
// 로드맵(SC-05) 풍경 그림 만들기 — node scripts/roadmap/build-scenes.mjs
// 시안(docs/design/app/sc05.html) 속 그림 함수를 그대로 돌려 계절마다 층별 SVG 파일로 내보낸다.
// 왜 파일인가: 그림 함수(25KB, 색 값 수백 개)를 화면 코드에 옮기면 토큰 규칙의 예외가 생기고, 학생은 네 계절을 모두 내려받는다.
//   파일이면 그 계절 것만 받고, 정답 그림은 시안 한 곳에만 남는다(DK-01).
// 시안이 바뀌면 다시 돌린다. 결과 파일을 손으로 고치지 않는다.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const mock = readFileSync(join(root, 'docs/design/app/sc05.html'), 'utf8')
const out = join(root, 'apps/client/public/img/roadmap')
mkdirSync(out, { recursive: true })

const end = mock.indexOf('window.ART=')
const script = mock.slice(mock.lastIndexOf('<script>', end) + 8, mock.indexOf('</script>', end))
const sandbox = { window: {} }
vm.runInNewContext(script, sandbox)
const { PAL, scene, train, defs, catenary, track, station, poles, crossing, far, treeL } =
  sandbox.window.ART

const W = 1200
const H = 270
const RAIL = 228 // 레일 높이(시안 paint()의 ry)
// 시안 paint()의 자리 값. 휴대폰은 가운데 약 590칸만 보여 역·건널목을 안으로 모은다
const LAYOUTS = {
  pc: { stationX: 740, crossX: 120, poles: [60, 470, 880], treeX: 330 },
  m: { stationX: 470, crossX: 860, poles: [330, 640, 900], treeX: 300 },
}

// 그 그림이 쓰는 정의(그라데이션·필터)만 남긴다
function usedDefs(all, body) {
  const items = all.match(/<(linearGradient|radialGradient|pattern|filter) id="[\s\S]*?<\/\1>/g)
  return `<defs>${items.filter((d) => body.includes(`#${/id="(\w+)"/.exec(d)[1]})`)).join('')}</defs>`
}
function save(name, p, body, viewBox = `0 0 ${W} ${H}`) {
  const [, , w, h] = viewBox.split(' ')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${w}" height="${h}">${usedDefs(defs(p, H), body)}${body}</svg>\n`
  if (/NaN|undefined/.test(svg)) throw new Error(`${name}: 그림에 빈 값이 있다`)
  writeFileSync(join(out, `${name}.svg`), svg.replace(/>\s+</g, '><'))
}

for (const [season, p] of Object.entries(PAL)) {
  const s = scene(season, { W, H, ry: RAIL, cars: 2 })
  const cloudsAt = s.sky.indexOf('<g class="cloud c2">')
  save(`${season}-sky`, p, s.sky.slice(0, cloudsAt))
  save(`${season}-clouds`, p, s.sky.slice(cloudsAt))
  for (const [name, o] of Object.entries(LAYOUTS)) {
    // 차단기 팔과 켜지는 등은 움직이므로 화면 코드가 그린다 → 기둥만 남긴다
    const post = crossing(o.crossX, RAIL)
      .replace(/<circle class="xglow[^>]*>/g, '')
      .replace(/(<circle class="xlamp[^>]*)fill="#ff4a3a"/g, '$1fill="#ff4a3a" opacity=".35"')
      .replace(/<g class="arm"[\s\S]*?<\/g>/, '')
    save(
      `${season}-far-${name}`,
      p,
      far(p, season, W, H, RAIL - 30) +
        treeL(p, season, o.treeX, RAIL, false) +
        station(p, o.stationX, RAIL) +
        poles(p, W, o.poles, 30, RAIL + 12) +
        post,
    )
  }
  save(`${season}-rail`, p, catenary(W, RAIL - 108, RAIL) + track(p, W, RAIL))
  // 전철: 원점 = 첫 차량 아래 레일. 문 불빛은 화면 코드가 연다. 2량이면 시안의 그림자 타원이 NaN이라 시안에서도 안 보인다
  const cars = train(p, 't', 2)
    .replace(/<ellipse[^>]*NaN[^>]*>/, '')
    .replace(/<rect class="dg"[^>]*>/g, '')
  save(`${season}-train`, p, cars, '-12 -116 458 130')
  save(`${season}-front`, p, s.front)
}
// 차단기 팔(계절과 상관없음): 축 (14, 2), 길이 190
const arm = /<g class="arm"[^>]*>([\s\S]*?)<\/g>/.exec(crossing(0, 0))[1]
save('arm', PAL.spring, arm, '8 -4 200 12')
