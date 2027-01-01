import { describe, expect, it } from 'vitest';
import { shouldHandleRestartKey, shouldStartDrag } from '../src/input';

function fakeElement(matches: string[]): Element {
  return {
    closest(selector: string) {
      return matches.some((m) => selector.includes(m)) ? this : null;
    },
  } as unknown as Element;
}

describe('UI 交互区不触发战场拖拽与指针捕获（重开/开始按钮可被真实鼠标点击）', () => {
  it('点击按钮或 HUD 卡片不启动拖拽，避免 setPointerCapture 抢走按钮 click', () => {
    expect(shouldStartDrag(fakeElement(['button']), true)).toBe(false);
    expect(shouldStartDrag(fakeElement(['.ng-card']), true)).toBe(false);
    expect(shouldStartDrag(fakeElement(['.ng-overlay']), true)).toBe(false);
  });

  it('点击战场画布/空地且当前无活动指针时正常启动拖拽', () => {
    expect(shouldStartDrag(fakeElement([]), false)).toBe(false);
    expect(shouldStartDrag(fakeElement([]), true)).toBe(true);
    expect(shouldStartDrag(null, true)).toBe(true);
  });
});

describe('重开快捷键判定', () => {
  it('非菜单状态下大小写 R（e.code=KeyR）都触发，忽略长按重复与输入法组合态', () => {
    expect(
      shouldHandleRestartKey({ code: 'KeyR', repeat: false, isComposing: false }, 'over'),
    ).toBe(true);
    expect(
      shouldHandleRestartKey({ code: 'KeyR', repeat: false, isComposing: false }, 'playing'),
    ).toBe(true);
    expect(shouldHandleRestartKey({ code: 'KeyR', repeat: true, isComposing: false }, 'over')).toBe(
      false,
    );
    expect(shouldHandleRestartKey({ code: 'KeyR', repeat: false, isComposing: true }, 'over')).toBe(
      false,
    );
    expect(
      shouldHandleRestartKey({ code: 'KeyR', repeat: false, isComposing: false }, 'menu'),
    ).toBe(false);
  });
});
