import { useEffect, useState } from 'react';
import { useStore } from './store';
import { tg } from './telegram';
import { applyTokens, telegramTokens, THEMES } from './themes/themes';
import { HomeScreen } from './screens/HomeScreen';
import { NewMatchScreen } from './screens/NewMatchScreen';
import { ScoresheetScreen } from './screens/ScoresheetScreen';
import { HandScreen } from './screens/HandScreen';
import { SettingsScreen } from './screens/SettingsScreen';

function useTheme() {
  const themeId = useStore((s) => s.themeId);
  const [tgTick, setTgTick] = useState(0);

  useEffect(() => {
    tg?.onEvent('themeChanged', () => setTgTick((n) => n + 1));
  }, []);

  useEffect(() => {
    const theme = THEMES.find((t) => t.id === themeId) ?? THEMES[0]!;
    const scheme = tg?.colorScheme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const tokens = theme.tokens ?? telegramTokens(tg?.themeParams, scheme);
    applyTokens(tokens);
    tg?.setHeaderColor?.(tokens.bg);
    tg?.setBackgroundColor?.(tokens.bg);
  }, [themeId, tgTick]);
}

function useBackButton() {
  const depth = useStore((s) => s.stack.length);
  const back = useStore((s) => s.back);
  useEffect(() => {
    if (!tg) return;
    if (depth > 1) tg.BackButton.show();
    else tg.BackButton.hide();
    tg.BackButton.onClick(back);
    return () => tg?.BackButton.offClick(back);
  }, [depth, back]);
}

export function App() {
  useTheme();
  useBackButton();
  const screen = useStore((s) => s.stack[s.stack.length - 1]!);

  switch (screen.name) {
    case 'home':
      return <HomeScreen />;
    case 'newMatch':
      return <NewMatchScreen />;
    case 'scoresheet':
      return <ScoresheetScreen matchId={screen.matchId} />;
    case 'hand':
      return <HandScreen matchId={screen.matchId} handId={screen.handId} />;
    case 'settings':
      return <SettingsScreen />;
  }
}
