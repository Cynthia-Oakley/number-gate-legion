// 临时自动演示入口，Task 6 替换为正式 Game 控制器
import './style.css';
import { GameRenderer } from './render/GameRenderer';
import { World } from './sim/world';
import { WorldLabels } from './ui/labels';

const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  root.style.position = 'fixed';
  root.style.inset = '0';
  const renderer = new GameRenderer(root);
  const labels = new WorldLabels(root);
  const world = new World();
  let last = performance.now();
  let acc = 0;
  const fixed = 1 / 60;

  const autoInput = () => {
    let targetX = 4.5;
    let targetZ = 7;
    const leftPillar = world.pillars.find((p) => p.hp === 3);
    if (leftPillar?.alive) {
      targetX = 4.5;
      targetZ = 6.5;
    } else {
      const outer = world.gates.filter((g) => g.alive && g.x > 4.5);
      const candidates = outer.length > 0 ? outer : world.gates.filter((g) => g.alive && g.x > 1.5);
      candidates.sort((a, b) => a.z - b.z || a.x - b.x);
      const next = candidates[0];
      if (next) {
        targetX = next.x;
        targetZ = next.z - 0.4;
      } else {
        targetX = 2;
        targetZ = world.anchorZ + 2;
      }
    }
    let ex = 0;
    let ez = 0;
    for (let i = 0; i < world.redCount; i++) {
      const dx = world.anchorX - world.rx[i];
      const dz = world.anchorZ - world.rz[i];
      const d = Math.hypot(dx, dz);
      if (d < 5.5 && d > 0.01) {
        const w = ((5.5 - d) / 5.5) ** 2 * 28;
        ex += (dx / d) * w;
        ez += (dz / d) * w;
      }
    }
    return {
      dx: (targetX - world.anchorX) * 2 + ex,
      dz: (targetZ - world.anchorZ) * 2 + ez,
    };
  };

  const loop = (now: number) => {
    const frameDt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += frameDt;
    const events = [];
    while (acc >= fixed) {
      const desired = autoInput();
      world.tick(fixed, { dx: desired.dx * fixed, dz: desired.dz * fixed });
      events.push(...world.drainEvents());
      acc -= fixed;
    }
    renderer.render(world, frameDt, events);
    labels.update(world, (x, y, z) => renderer.projectToScreen(x, y, z));
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  (window as unknown as { __demoWorld: World }).__demoWorld = world;
}
