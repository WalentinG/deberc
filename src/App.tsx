import { detectLang, setLang } from './i18n';
import { useEffect, useState } from 'react';
import { useStore } from './store';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ImageViewer } from './components/ImageViewer';
import { setHapticsEnabled, tg } from './telegram';
import { activeTheme, applyTheme, themeTokens } from './themes/themes';
import { ThemeDecor } from './components/Decor';
import { HomeScreen } from './screens/HomeScreen';
import { NewMatchScreen } from './screens/NewMatchScreen';
import { ScoresheetScreen } from './screens/ScoresheetScreen';
import { HandScreen } from './screens/HandScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { RulesScreen } from './screens/RulesScreen';
import { EndScreen } from './screens/EndScreen';
import { StakeScreen } from './screens/StakeScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { SeriesScreen } from './screens/SeriesScreen';
import { NewRoundRobinScreen } from './screens/NewRoundRobinScreen';
import { RoundRobinScreen } from './screens/RoundRobinScreen';
import { SeriesSettingsScreen } from './screens/SeriesSettingsScreen';
import { AppearanceScreen } from './screens/AppearanceScreen';
import { DealerStyleScreen, HandOrderScreen, ScoreHeaderScreen, LedgerFontScreen, LedgerFormatScreen, MarkStyleScreen } from './screens/MarksScreen';
import { ChangelogScreen } from './screens/ChangelogScreen';
import { DisputesScreen, HowToScreen, RulesHelpScreen } from './screens/HelpScreens';
import { AchievementsHelpScreen } from './screens/AchievementsHelpScreen';
import { useFullscreen } from './hooks/useFullscreen';
import { useWakeLock } from './hooks/useWakeLock';
import { useKeyboardOpen } from './hooks/useKeyboardOpen';

function useTheme() {
  const themeId = useStore((s) => s.themeId);
  const [tgTick, setTgTick] = useState(0);

  useEffect(() => {
    tg?.onEvent('themeChanged', () => setTgTick((n) => n + 1));
  }, []);

  useEffect(() => {
    // Неготовая тема («скоро») или неизвестный id (например, удалённое «Зелёное сукно») — «Как в Telegram».
    const theme = activeTheme(themeId);
    const tgScheme = tg?.colorScheme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const tokens = themeTokens(theme, tg?.themeParams, tgScheme);
    applyTheme(theme, tokens, theme.scheme ?? tgScheme);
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
  // Язык ставим до рендера экранов: t() читает его синхронно. key={lang} перерисовывает всё при смене.
  const language = useStore((s) => s.settings.language);
  const lang = language ?? detectLang(tg?.initDataUnsafe?.user?.language_code ?? navigator.language);
  setLang(lang);
  useTheme();
  useBackButton();
  const haptics = useStore((s) => s.settings.haptics);
  useEffect(() => {
    setHapticsEnabled(haptics);
  }, [haptics]);

  const screen = useStore((s) => s.stack[s.stack.length - 1]!);
  useFullscreen();
  useKeyboardOpen();
  // Экран не гаснет (по настройке), пока открыта записка или ввод сдачи незаконченной партии.
  const keepAwake = useStore((s) => {
    if (!s.settings.keepAwake) return false;
    if (screen.name !== 'scoresheet' && screen.name !== 'hand') return false;
    const match = s.matches.find((m) => m.id === screen.matchId);
    return Boolean(match && match.finishedAt === null);
  });
  useWakeLock(keepAwake);
  // Каждый экран открывается с начала страницы.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  return (
    <>
      <CurrentScreen key={lang} screen={screen} />
      <ThemeDecor />
      <ConfirmDialog />
      <ImageViewer />
    </>
  );
}

function CurrentScreen({ screen }: { screen: ReturnType<typeof useStore.getState>['stack'][number] }) {
  switch (screen.name) {
    case 'home':
      return <HomeScreen />;
    case 'newMatch':
      return <NewMatchScreen />;
    case 'scoresheet':
      return <ScoresheetScreen matchId={screen.matchId} />;
    case 'hand':
      return <HandScreen matchId={screen.matchId} handId={screen.handId} />;
    case 'rules':
      return <RulesScreen scope={screen.scope} />;
    case 'end':
      return <EndScreen matchId={screen.matchId} />;
    case 'stake':
      return <StakeScreen matchId={screen.matchId} />;
    case 'series':
      return <SeriesScreen seriesId={screen.seriesId} />;
    case 'newRoundRobin':
      return <NewRoundRobinScreen />;
    case 'roundRobin':
      return <RoundRobinScreen id={screen.id} />;
    case 'history':
      return <HistoryScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'seriesSettings':
      return <SeriesSettingsScreen />;
    case 'appearance':
      return <AppearanceScreen />;
    case 'ledgerFormat':
      return <LedgerFormatScreen />;
    case 'markStyle':
      return <MarkStyleScreen />;
    case 'ledgerFont':
      return <LedgerFontScreen />;
    case 'dealerStyle':
      return <DealerStyleScreen />;
    case 'scoreHeader':
      return <ScoreHeaderScreen />;
    case 'handOrder':
      return <HandOrderScreen />;
    case 'changelog':
      return <ChangelogScreen />;
    case 'helpHowTo':
      return <HowToScreen />;
    case 'helpRules':
      return <RulesHelpScreen />;
    case 'helpDisputes':
      return <DisputesScreen />;
    case 'helpAchievements':
      return <AchievementsHelpScreen focus={screen.focus} />;
  }
}
