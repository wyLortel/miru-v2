import { describe, expect, it, vi } from 'vitest'

import { blockWhenAriaDisabled } from './aria-disabled'

const event = () => ({ preventDefault: vi.fn() })

describe('aria-disabled 버튼', () => {
  it('aria-disabled 버튼은 Enter·Space·클릭 모두 onClick을 부르지 않는다', () => {
    // 키보드 Enter·Space도 브라우저에서는 click 이벤트로 온다 → click 한 길만 막으면 된다
    for (const value of [true, 'true'] as const) {
      const onClick = vi.fn()
      const e = event()
      blockWhenAriaDisabled(value, onClick)?.(e)
      expect(onClick).not.toHaveBeenCalled()
      expect(e.preventDefault).toHaveBeenCalled()
    }
  })

  it('켜진 버튼은 onClick을 그대로 부른다', () => {
    for (const value of [undefined, false, 'false'] as const) {
      const onClick = vi.fn()
      blockWhenAriaDisabled(value, onClick)?.(event())
      expect(onClick).toHaveBeenCalledOnce()
    }
  })
})
