import { describe, expect, it } from 'vitest';
import { talentIndexFromKeyCode } from '../src/ui/talentKeys';

describe('天赋三选一键盘守卫映射', () => {
  it('主键盘与小键盘 1/2/3 映射到 0/1/2，其它键（含 R、Esc、4）不触发选卡', () => {
    expect(talentIndexFromKeyCode('Digit1')).toBe(0);
    expect(talentIndexFromKeyCode('Numpad1')).toBe(0);
    expect(talentIndexFromKeyCode('Digit2')).toBe(1);
    expect(talentIndexFromKeyCode('Numpad2')).toBe(1);
    expect(talentIndexFromKeyCode('Digit3')).toBe(2);
    expect(talentIndexFromKeyCode('Numpad3')).toBe(2);
    for (const k of ['KeyR', 'KeyP', 'Escape', 'Digit4', 'Numpad4', 'Space', 'KeyA']) {
      expect(talentIndexFromKeyCode(k)).toBeNull();
    }
  });
});
