import type { CSSProperties } from 'react';
import { tr } from '../i18n';
import { Fir, Snowman } from '../components/Decor';
import { Badge } from '../components/Chip';
import { Icon } from '../components/Icon';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { useStore } from '../store';
import { haptic, isInTelegram, systemScheme, tg } from '../telegram';
import { knownSchemeMode, resolveTheme, SCHEME_MODES, THEMES, themeVars, tokensStyle, type SchemeMode, type Theme } from '../themes/themes';

/** 10 · Оформление: светлая / темная / авто и выбор темы. Темы описаны в src/themes/themes.ts. */
export function AppearanceScreen() {
  const themeId = useStore((s) => s.themeId);
  const setTheme = useStore((s) => s.setTheme);
  const mode = knownSchemeMode(useStore((s) => s.settings.colorScheme));
  const patchSettings = useStore((s) => s.patchSettings);

  return (
    <Screen>
      <TopBar title={tr("Оформление")} />
      <SegmentedControl<SchemeMode>
        label={tr("Светлая или темная")}
        value={mode}
        options={SCHEME_MODES.map((m) => ({ value: m.id, label: tr(m.title) }))}
        onChange={(value) => {
          haptic.tap();
          patchSettings({ colorScheme: value });
        }}
      />
      <div className="muted" style={{ fontSize: 13, lineHeight: 1.4 }}>
        {isInTelegram ? tr("«Авто» — светлая или темная, как в Telegram.") : tr("«Авто» — светлая или темная, как на устройстве.")}
      </div>

      <div className="theme-grid">
        {THEMES.map((theme) => (
          <ThemeCard
            key={theme.id}
            theme={theme}
            mode={mode}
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

function ThemeCard({ theme, mode, selected, onSelect }: { theme: Theme; mode: SchemeMode; selected: boolean; onSelect: () => void }) {
  // Превью — цвета темы в выбранной схеме (те же, что получит приложение); у «скоро» — цвета из описания темы.
  // Характер темы (например, шапочка) — классом theme-card__preview--<decor>; шрифт цифр — шрифтом темы.
  const { scheme, tokens } = resolveTheme(theme, mode, { params: tg?.themeParams, scheme: systemScheme() });
  const p = theme.comingSoon ? theme.preview : null;
  const style: CSSProperties = theme.comingSoon ? {} : (tokensStyle(tokens) as CSSProperties);
  if (p?.bg) style.background = p.bg;
  if (p?.text) style.color = p.text;
  if (theme.fonts?.num) style.fontFamily = theme.fonts.num;
  // Переменные декора (цвета елочки, снеговика и т. п.) — для той же схемы.
  Object.assign(style, themeVars(theme, scheme));
  return (
    <button className="theme-card" aria-pressed={selected} disabled={theme.comingSoon} onClick={onSelect}>
      <span
        className={theme.decor ? `theme-card__preview theme-card__preview--${theme.decor}` : 'theme-card__preview'}
        style={style}
        data-testid={`theme-preview-${theme.id}`}
        data-scheme={scheme}
      >
        544
        {theme.decor === 'newyear' && (
          <span className="decor-preview" aria-hidden="true">
            <Fir />
            <Snowman />
          </span>
        )}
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
