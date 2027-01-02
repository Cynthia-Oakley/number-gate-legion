import { readFileSync } from 'node:fs';
import { LEVEL_CURVE } from '../src/config/levels';
import { type BotKind, type HeadlessResult, runHeadlessLevel } from '../src/sim/ai';
import { generateLevelConfig, themeForLevel } from '../src/sim/levelGen';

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
const endlessMaxSeconds = argValue('--endless-max-seconds', 300);
const levels = argList('--levels', [1, 2, 3, 4, 5, 6]);
const policies: Array<{ kind: BotKind; label: string }> = [
  { kind: 'idle', label: 'idle 挂机不动' },
  { kind: 'random', label: 'random 瞎打乱走' },
  { kind: 'greedy', label: 'greedy 只认牌面' },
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

const pkgVersion = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  .version as string;
const percentile = (nums: number[], p: number) => {
  if (!nums.length) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))))];
};
console.log(`=== 数字门军团 v${pkgVersion} · 关卡胜率矩阵与无尽生存矩阵仿真 ===`);
console.log(
  `每格 ${seedsCount} 个 seed（关卡 1001+i / 无尽 5001+i），关卡限时 ${maxSeconds}s、无尽限时 ${endlessMaxSeconds}s，步长 1/30s\n`,
);

let globalMaxBlue = 0;
let globalMaxRed = 0;
let globalNonFinite = 0;
let maxCpu = 0;
const tStart = performance.now();

console.log('=== 一、关卡模式胜率矩阵（六主题） ===');
for (const level of levels) {
  const theme = themeForLevel(level);
  const bossKinds = new Map<string, number>();
  const segKindCounts = new Map<string, number>();
  let dualSegCount = 0;
  let totalSegs = 0;
  for (let i = 0; i < seedsCount; i++) {
    const lc = generateLevelConfig(level, 1001 + i, LEVEL_CURVE);
    totalSegs += lc.segments.length;
    for (const seg of lc.segments) {
      segKindCounts.set(seg.kind, (segKindCounts.get(seg.kind) ?? 0) + 1);
      if (seg.bosses.length === 2) dualSegCount++;
      for (const b of seg.bosses) bossKinds.set(b.kind, (bossKinds.get(b.kind) ?? 0) + 1);
    }
  }
  console.log(
    `--- 第 ${level} 关 · 主题 ${theme.name}（跨 ${seedsCount} 种子段数均值 ${(totalSegs / seedsCount).toFixed(2)}） ---`,
  );
  console.log(
    `    Boss 类型分布(共 ${[...bossKinds.values()].reduce((a, b) => a + b, 0)} 只): ${[
      ...bossKinds.entries(),
    ]
      .sort((a, b) => b[1] - a[1])
      .map(
        ([k, v]) =>
          `${k}=${(
            (v /
              Math.max(
                1,
                [...bossKinds.values()].reduce((a, b) => a + b, 0),
              )) *
              100
          ).toFixed(1)}%`,
      )
      .join(
        ', ',
      )} | 段类型: ${[...segKindCounts.entries()].map(([k, v]) => `${k}=${((v / totalSegs) * 100).toFixed(1)}%`).join('/')} | 双Boss段均值 ${(dualSegCount / seedsCount).toFixed(2)}个/关`,
  );
  const ttkByBot: Record<string, number[]> = {};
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
    const nonFinite = rs.reduce((s, r) => s + r.nonFiniteTicks, 0);
    const cpuAvg = avg(rs.map((r) => r.cpuMs));
    globalMaxBlue = Math.max(globalMaxBlue, maxBlue);
    globalMaxRed = Math.max(globalMaxRed, maxRed);
    globalNonFinite += nonFinite;
    maxCpu = Math.max(maxCpu, cpuAvg);
    ttkByBot[p.kind] = rs.flatMap((r) => r.bossTtks);
    console.log(
      `${p.label.padEnd(20, '　')} 胜率 ${winRate.padStart(5)}%` +
        ` | 胜局均时 ${(wins.length ? avg(wins.map((r) => r.timeSeconds)).toFixed(1) : '-').padStart(5)}s` +
        ` | 超时 ${String(timeouts).padStart(2)}` +
        ` | 杀Boss均 ${avg(rs.map((r) => r.bossesKilled)).toFixed(2)}` +
        ` | 终局E中位 ${median(rs.map((r) => r.endEquivalent))
          .toFixed(0)
          .padStart(7)}` +
        ` | 峰值E均 ${avg(rs.map((r) => r.maxEquivalent))
          .toFixed(0)
          .padStart(8)}` +
        ` | 模型峰 ${maxBlue}/${maxRed}` +
        ` | 天赋均 ${avg(rs.map((r) => r.talentPicks)).toFixed(1)} | CPU均 ${cpuAvg.toFixed(0)}ms`,
    );
  }
  for (const bot of ['casual', 'smart']) {
    const ttks = ttkByBot[bot] ?? [];
    if (ttks.length) {
      const fast = ttks.filter((t) => t < 2.5).length;
      console.log(
        `    [${bot} Boss存活TTK] n=${ttks.length} P10=${percentile(ttks, 0.1).toFixed(2)}s 中位=${median(ttks).toFixed(2)}s P90=${percentile(ttks, 0.9).toFixed(2)}s | <2.5s秒杀率 ${((fast / ttks.length) * 100).toFixed(1)}%`,
      );
    }
  }
  console.log('');
}

console.log('=== 二、无尽模式生存矩阵 ===');
for (const p of policies) {
  const rs: HeadlessResult[] = [];
  for (let i = 0; i < seedsCount; i++) {
    rs.push(
      runHeadlessLevel({
        bot: p.kind,
        level: 1,
        runMode: 'endless',
        seed: 5001 + i,
        maxSeconds: endlessMaxSeconds,
      }),
    );
  }
  const segs = rs.map((r) => r.segmentReached);
  const caps = rs.filter((r) => r.timeout).length;
  const nonFinite = rs.reduce((s, r) => s + r.nonFiniteTicks, 0);
  const maxBlue = Math.max(...rs.map((r) => r.maxBlueModelsSeen));
  const maxRed = Math.max(...rs.map((r) => r.maxRedModelsSeen));
  globalMaxBlue = Math.max(globalMaxBlue, maxBlue);
  globalMaxRed = Math.max(globalMaxRed, maxRed);
  globalNonFinite += nonFinite;
  console.log(
    `${p.label.padEnd(20, '　')} 平均坚持 ${avg(segs).toFixed(2)} 段` +
      ` | 中位 ${median(segs).toFixed(1)}` +
      ` | 最大段 ${Math.max(...segs)}` +
      ` | 平均杀Boss ${avg(rs.map((r) => r.bossesKilled)).toFixed(1)}` +
      ` | 平均存活 ${avg(rs.map((r) => r.timeSeconds)).toFixed(1)}s` +
      ` | 打满限时未死 ${caps}` +
      ` | 模型峰 ${maxBlue}/${maxRed}`,
  );
  const ttks = rs.flatMap((r) => r.bossTtks);
  if (ttks.length) {
    const fast = ttks.filter((t) => t < 2.5).length;
    console.log(
      `    Boss TTK 中位 ${median(ttks).toFixed(2)}s (P10 ${percentile(ttks, 0.1).toFixed(2)}s / P90 ${percentile(ttks, 0.9).toFixed(2)}s) | <2.5s ${((fast / ttks.length) * 100).toFixed(1)}%`,
    );
  }
}

console.log(
  `\n汇总：全局蓝模型峰值 ${globalMaxBlue}、红模型峰值 ${globalMaxRed}、非有限帧数 ${globalNonFinite}、单格最大平均 CPU ${maxCpu.toFixed(0)}ms、总耗时 ${((performance.now() - tStart) / 1000).toFixed(1)}s`,
);
