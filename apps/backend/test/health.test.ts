import { describe, expect, it } from 'vitest'
import app from '../src/index'

//describe 관련된 테스트를 하나로 묶음
//it 하나의 검증 시나리오
//expect() 실ㅔ 결과를 검증
//toBe() 기대하는 값과 비교
//toMatchObject() 객ㅔ에 기대하는 값이 들어있는지 비교
describe('Health Check API', () => {
  it('정상 요청에는 200을 반환한다', async () => {
    const response = await app.request('/api/v2/health')

    expect(response.status).toBe(200)

    const body = await response.json()

    expect(body).toMatchObject({
      status: 'ok',
    })
  })

  it('존재하지 않는 api는 404를 반환한다', async () => {
    const response = await app.request('/api/v2/not-found')

    expect(response.status).toBe(404)
  })
})
