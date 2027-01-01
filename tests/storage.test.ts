import { describe, expect, it } from 'vitest';
import { levelSeed } from '../src/sim/levelGen';
import { World } from '../src/sim/world';
import { loadMaxCleared, nextMaxCleared, saveMaxCleared } from '../src/ui/progress';

describe('最高通关记录存取（容错 localStorage 异常与脏数据）', () => {
  it('nextMaxCleared 只增不减', () => {
    expect(nextMaxCleared(3, 2)).toBe(3);
    expect(nextMaxCleared(0, 1)).toBe(1);
    expect(nextMaxCleared(2, 5)).toBe(5);
  });

  it('存取正常往返，负数/非数字/抛异常环境均安全回退', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };
    expect(loadMaxCleared(storage)).toBe(0);
    saveMaxCleared(storage, 4);
    expect(loadMaxCleared(storage)).toBe(4);

    map.set('ngl:maxClearedLevel', '-5');
    expect(loadMaxCleared(storage)).toBe(0);
    map.set('ngl:maxClearedLevel', 'abc');
    expect(loadMaxCleared(storage)).toBe(0);

    const bad = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(loadMaxCleared(bad)).toBe(0);
    expect(() => saveMaxCleared(bad, 5)).not.toThrow();
    expect(() => saveMaxCleared(null, 5)).not.toThrow();
  });
});

describe('每关独立标准开局不串状态', () => {
  it('同一关卡两次新开局初始配置完全一致，修改其中一个不影响另一个', () => {
    const a = new World({ level: 4, seed: levelSeed(4) });
    const b = new World({ level: 4, seed: levelSeed(4) });
    expect(a.blueEquivalent).toBe(b.blueEquivalent);
    expect(a.weaponLevel).toBe(b.weaponLevel);
    expect(a.gates.length).toBe(b.gates.length);
    a.weaponLevel = 99;
    a.gates[0].alive = false;
    a.anchorX = 7;
    expect(b.weaponLevel).not.toBe(99);
    expect(b.anchorX).not.toBe(7);
    expect(b.gates[0].alive).toBe(true);
  });
});
