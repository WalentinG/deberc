import { useStore } from '../store';
import { THEMES } from '../themes/themes';

export function SettingsScreen() {
  const themeId = useStore((s) => s.themeId);
  const setTheme = useStore((s) => s.setTheme);

  return (
    <div>
      <h1>Настройки</h1>
      <h2>Оформление</h2>
      <div className="section">
        {THEMES.map((t) => (
          <button key={t.id} className="row" aria-pressed={t.id === themeId} onClick={() => setTheme(t.id)}>
            <span className="grow">{t.title}</span>
            {t.id === themeId && <span aria-hidden="true">✓</span>}
          </button>
        ))}
      </div>
      <p className="hint" style={{ margin: '8px 16px' }}>
        «Как в Telegram» подстраивается под светлую и тёмную тему вашего Telegram.
      </p>
    </div>
  );
}
