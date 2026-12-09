import type { CSSProperties } from 'react';
import { tr } from '../i18n';
import { SantaHat } from '../components/Decor';
import { Badge } from '../components/Chip';
import { Toggle } from '../components/Controls';
import { Icon } from '../components/Icon';
import { Screen, TopBar } from '../components/Screen';
import { useStore } from '../store';
import { haptic } from '../telegram';
import { THEMES, themeVars, type Theme } from '../themes/themes';

/** 10 · Оформление: выбор темы. Темы описаны в src/themes/themes.ts. */
export function AppearanceScreen() {
  const themeId = useStore((s) => s.themeId);
  const setTheme = useStore((s) => s.setTheme);

  return (
    <Screen
      footer={
        <div className="card list">
          {/* TODO: ручной выбор светлой/тёмной схемы. Сейчас «Как в Telegram» всегда следует за Telegram. */}
          <div className="list-row">
            <span className="list-row__text">{tr("Светлый/тёмный как в Telegram")}</span>
            <Toggle label={tr("Светлый/тёмный как в Telegram")} on disabled />
          </div>
        </div>
      }
    >
      <TopBar title={tr("Оформление")} />
      <div className="muted" style={{ fontSize: 13, lineHeight: 1.4 }}>
        {tr("Тема применяется сразу и сохраняется на этом устройстве. Темы с пометкой «скоро» ещё в работе.")}
      </div>

      <div className="theme-grid">
        {THEMES.map((theme) => (
          <ThemeCard
            key={theme.id}
            theme={theme}
            selected={theme.id === themeId}
            onSelect={() => {
              haptic.tap();
              setTheme(theme.id);
            }}
          />
        ))}
      </div>
    </Screen>
  );
}

function ThemeCard({ theme, selected, onSelect }: { theme: Theme; selected: boolean; onSelect: () => void }) {
  // Цвета превью приходят из описания темы; чего нет (у «Как в Telegram» — всё) — рисуется текущими токенами (CSS).
  // Характер темы (например, шапочка) — классом theme-card__preview--<decor>; шрифт цифр — шрифтом темы.
  const p = theme.preview;
  const style: CSSProperties = {};
  if (p?.bg) style.background = p.bg;
  if (p?.text) style.color = p.text;
  if (theme.fonts?.num) style.fontFamily = theme.fonts.num;
  // Переменные декора (цвета шапочки и т. п.) — чтобы превью было видно в любой текущей теме.
  Object.assign(style, themeVars(theme, 'light'));
  return (
    <button className="theme-card" aria-pressed={selected} disabled={theme.comingSoon} onClick={onSelect}>
      <span
        className={theme.decor ? `theme-card__preview theme-card__preview--${theme.decor}` : 'theme-card__preview'}
        style={style}
        data-testid={`theme-preview-${theme.id}`}
      >
        544
        {theme.decor === 'newyear' && <SantaHat className="decor-hat--preview" />}
        <span className="theme-card__swatch" style={p?.accent ? { background: p.accent } : undefined} />
      </span>
      <span className="theme-card__name">
        {tr(theme.title)}
        {selected && (
          <span style={{ color: 'var(--dn-accent)', display: 'flex' }}>
            <Icon name="check" size={14} stroke={3} />
          </span>
        )}
        {theme.comingSoon && <Badge>{tr("скоро")}</Badge>}
      </span>
    </button>
  );
}
