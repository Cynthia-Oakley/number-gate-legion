import { type BotKind, type HeadlessResult, runHeadlessLevel } from '../src/sim/ai';

function argValue(flag: string, fallback: number): number {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) {
    const v = Number(process.argv[idx + 1]);
    if (Number.isFinite(v) && v > 0) return v;
  }
  return fallback;
}

function argList(flag: string, fallback: number[]): number[] {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) {
    const list = process.argv[idx + 1]
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 1);
    if (list.length > 0) return list;
  }
  return fallback;
}

const seedsCount = argValue('--seeds', 30);
const maxSeconds = argValue('--max-seconds', 200);
const levels = argList('--levels', [1, 2, 3, 5, 10, 20]);
const policies: Array<{ kind: BotKind; label: string }> = [
  { kind: 'idle', label: 'idle 挂机不动' },
  { kind: 'random', label: 'random 瞎打乱走' },
  { kind: 'greedy', label: 'greedy 只认牌面数字' },
  { kind: 'casual', label: 'casual 普通玩家' },
  { kind: 'smart', label: 'smart 认真玩家' },
];

const avg = (nums: number[]) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0);
const median = (nums: number[]) => {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

console.log('=== 数字门军团 v0.2.0 · 多关卡五档策略胜率仿真 ===');
console.log(`每格 ${seedsCount} 个 seed（1001 起），单局限时 ${maxSeconds}s，步长 1/30s\n`);

let globalMaxBlue = 0;
let globalMaxRed = 0;
let maxCpu = 0;
const tStart = performance.now();

for (const level of levels) {
  console.log(`--- 第 ${level} 关 ---`);
  for (const p of policies) {
    const rs: HeadlessResult[] = [];
    for (let i = 0; i < seedsCount; i++) {
      rs.push(runHeadlessLevel({ bot: p.kind, level, seed: 1001 + i, maxSeconds }));
    }
    const wins = rs.filter((r) => r.phase === 'victory');
    const timeouts = rs.filter((r) => r.timeout).length;
    const winRate = ((wins.length / seedsCount) * 100).toFixed(1);
    const maxBlue = Math.max(...rs.map((r) => r.maxBlueModelsSeen));
    const maxRed = Math.max(...rs.map((r) => r.maxRedModelsSeen));
    const cpuAvg = avg(rs.map((r) => r.cpuMs));
    globalMaxBlue = Math.max(globalMaxBlue, maxBlue);
    globalMaxRed = Math.max(globalMaxRed, maxRed);
    maxCpu = Math.max(maxCpu, cpuAvg);
    console.log(
      `${p.label.padEnd(22, '　')} 胜率 ${winRate.padStart(5)}%` +
        ` | 胜局均时 ${(wins.length ? avg(wins.map((r) => r.timeSeconds)).toFixed(1) : '-').padStart(5)}s` +
        ` | 平均存活 ${avg(rs.map((r) => r.timeSeconds))
          .toFixed(1)
          .padStart(5)}s` +
        ` | 平均击杀Boss ${avg(rs.map((r) => r.bossesKilled)).toFixed(2)}` +
        ` | 终局E中位 ${median(rs.map((r) => r.endEquivalent))
          .toFixed(0)
          .padStart(7)}` +
        ` | 均武器Lv ${avg(rs.map((r) => r.weaponLevel)).toFixed(1)}` +
        ` | 超时 ${timeouts}` +
        ` | 模型峰值 ${maxBlue}/${maxRed} | CPU均 ${cpuAvg.toFixed(0)}ms`,
    );
  }
  console.log('');
}

console.log(
  `汇总：全局蓝模型峰值 ${globalMaxBlue}、红模型峰值 ${globalMaxRed}、单局最大平均 CPU ${maxCpu.toFixed(0)}ms、总耗时 ${((performance.now() - tStart) / 1000).toFixed(1)}s`,
);
