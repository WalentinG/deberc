import { useState } from 'react';
import { tr } from '../i18n';
import { haptic } from '../telegram';

/** Частые игры — всегда под рукой; остальные — за «•••». */
export const QUICK_GAMES = [162, 182, 202, 212, 232];

/**
 * «За слово — номером игры»: сегменты 162 · 182 · 202 · 212 · 232 и «•••». «•••» раскрывает под ними остальные игры
 * сеткой; выбрали редкую — список сворачивается, а на месте «•••» её число.
 */
export function GamePicker({ games, game, onChange }: { games: readonly number[]; game: number; onChange: (game: number) => void }) {
  const quick = QUICK_GAMES.filter((g) => games.includes(g));
  const rest = games.filter((g) => !quick.includes(g));
  const rare = !quick.includes(game);
  const [open, setOpen] = useState(false);
  const pick = (g: number) => {
    haptic.tap();
    setOpen(false);
    onChange(g);
  };
  return (
    <div className="game-picker" data-testid="game-picker">
      <div className="seg game-picker__seg" role="group" aria-label={tr('Игра')}>
        {quick.map((g) => (
          <button key={g} type="button" className="seg__item game-picker__item" aria-pressed={g === game} onClick={() => pick(g)}>
            {g}
          </button>
        ))}
        {rest.length > 0 && (
          <button
            type="button"
            className="seg__item game-picker__item game-picker__more"
            aria-pressed={rare}
            aria-expanded={open}
            aria-label={rare ? tr(`Игра ${game}, другие игры`) : tr('Другие игры')}
            onClick={() => {
              haptic.tap();
              setOpen(!open);
            }}
          >
            {rare ? game : '•••'}
          </button>
        )}
      </div>
      {open && (
        <div className="game-picker__more-grid" role="group" aria-label={tr('Другие игры')}>
          {rest.map((g) => (
            <button key={g} type="button" className="game-picker__cell" aria-pressed={g === game} onClick={() => pick(g)}>
              {g}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
