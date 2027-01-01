import { Game } from './game';

const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  const game = new Game(root);
  game.start();
  if (import.meta.env.DEV) {
    (window as unknown as { __game: Game }).__game = game;
  }
}
