import { describe, expect, it } from 'vitest';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

function meleeWorld(mutate?: Parameters<typeof makeTestConfig>[0]) {
  const w = new World(
    makeTestLevel(),
    5,
    makeTestConfig((c) => {
      c.controls.autoAdvance = false;
      c.squad.followSpeed = 0;
      c.red.speed = 0;
      c.archer.fireInterval = 9999; // 隔离远程箭矢，纯测近战
      if (mutate) mutate(c);
    }),
  );
  w.bosses.length = 0;
  w.blueCount = 0;
  return w;
}

describe('近战按血量单体互殴（替代严格 1:1 换命）', () => {
  it('红兵每次冷却对 1 个最近蓝兵扣 HP，蓝兵不掉血即不死且红兵不陪死', () => {
    const w = meleeWorld();
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.spawnRedGroup(0.3, 0, 1, 1, 1, 45, true);
    w.rcool[0] = 0;
    w.bmelee.fill(999); // 禁止蓝兵反击干扰血量观察
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.blueCount).toBe(1);
    expect(w.redCount).toBe(1);
    expect(w.bhp[0]).toBeCloseTo(w.config.archer.hp - w.config.red.damageBase, 5);
    // 首击后未重置满间隔不应立即二连击
    w.rcool[0] = 0.2;
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.bhp[0]).toBeCloseTo(w.config.archer.hp - w.config.red.damageBase, 5);
  });

  it('高阶蓝兵血厚不被低级红兵秒，且能靠反击打死低血红兵', () => {
    const w = meleeWorld();
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.btier[0] = 3; // maxHp = hp1 * 9 = 36
    w.bhp[0] = w.config.archer.hp * w.config.tier.mergeK ** 2;
    w.bmelee[0] = 0;
    w.spawnRedGroup(0.3, 0, 1, 1, 1, 45, true);
    w.rcool[0] = 0;
    for (let i = 0; i < 90; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(w.blueCount).toBe(1);
    expect(w.redCount).toBe(0); // 蓝兵近战反击杀死了 3 HP 红兵
    expect(w.bhp[0]).toBeGreaterThan(w.config.archer.hp); // 远未被打死
  });

  it('多只红兵同 tick 围殴同一蓝兵造成累加单体伤害而非仅换死 1 只', () => {
    const w = meleeWorld((c) => (c.red.firstHitDelay = 0));
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.spawnRedGroup(0.2, 0, 1, 1, 1, 45, true);
    w.spawnRedGroup(-0.2, 0, 1, 1, 1, 45, true);
    w.spawnRedGroup(0, 0.2, 1, 1, 1, 45, true);
    for (let i = 0; i < w.redCount; i++) {
      w.rcool[i] = 0;
      w.bcool[i] = 999;
    }
    w.bmelee[0] = 999;
    w.tick(DT, { dx: 0, dz: 0 });
    // 3 只红兵各打 1 点伤害，4 血蓝兵剩 1 血不死（旧的 1:1 逻辑蓝兵必死且红兵死 1）
    expect(w.blueCount).toBe(1);
    expect(w.redCount).toBe(3);
    expect(w.bhp[0]).toBeCloseTo(w.config.archer.hp - 3 * w.config.red.damageBase, 5);
  });
});
