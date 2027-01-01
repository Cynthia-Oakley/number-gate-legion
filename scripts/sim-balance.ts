import { type BotPolicy, type HeadlessResult, runHeadlessGame } from './bot';

function argValue(flag: string, fallback: number): number {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) {
    const v = Number(process.argv[idx + 1]);
    if (Number.isFinite(v) && v > 0) return v;
  }
  return fallback;
}

const seedsCount = argValue('--seeds', 30);
const maxSeconds = argValue('--max-seconds', 180);
const avg = (nums: number[]) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0);

console.log('=== 数字门军团 · 无头数值平衡仿真 ===');
console.log(`样本：${seedsCount} 个 seed（1001..${1000 + seedsCount}），限时 ${maxSeconds}s\n`);

const policies: Array<{ key: BotPolicy; label: string; maxS: number }> = [
  { key: 'smart', label: 'smart（认真看红圈）', maxS: maxSeconds },
  { key: 'casual', label: 'casual（普通反应 0.28s）', maxS: maxSeconds },
  { key: 'distracted', label: 'distracted（贪门迟钝 0.6s）', maxS: maxSeconds },
  { key: 'greedy-stationary', label: 'greedy-stationary（完全站桩）', maxS: 90 },
];

for (const p of policies) {
  const rs: HeadlessResult[] = [];
  for (let i = 0; i < seedsCount; i++) rs.push(runHeadlessGame(p.key, 1001 + i, p.maxS));
  const wins = rs.filter((r) => r.phase === 'victory');
  console.log(
    `${p.label.padEnd(26, '　')} 胜率 ${((wins.length / seedsCount) * 100).toFixed(1).padStart(5)}%` +
      ` | 胜局均时 ${(wins.length ? avg(wins.map((r) => r.timeSeconds)).toFixed(1) : '-').padStart(5)}s` +
      ` | 场均锤损 ${avg(rs.map((r) => r.slamLost))
        .toFixed(0)
        .padStart(3)}` +
      ` | 场均近损 ${avg(rs.map((r) => r.meleeLost))
        .toFixed(1)
        .padStart(4)}` +
      ` | 胜局均余兵 ${(wins.length ? avg(wins.map((r) => r.blueRemaining)).toFixed(0) : '-').padStart(3)}` +
      ` | CPU ${avg(rs.map((r) => r.cpuMs)).toFixed(0)}ms`,
  );
}
