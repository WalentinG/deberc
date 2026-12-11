import { detectLang, setLang } from './i18n';
import { useEffect, useState } from 'react';
import { useStore } from './store';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ImageViewer } from './components/ImageViewer';
import { paintTelegramChrome, setHapticsEnabled, startParam, systemScheme, tg } from './telegram';
import { activeTheme, applyTheme, resolveTheme } from './themes/themes';
import { ThemeDecor } from './components/Decor';
import { HomeScreen } from './screens/HomeScreen';
import { NewMatchScreen } from './screens/NewMatchScreen';
import { ScoresheetScreen } from './screens/ScoresheetScreen';
import { HandScreen } from './screens/HandScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { RulesScreen } from './screens/RulesScreen';
import { EndScreen } from './screens/EndScreen';
import { MatchSettingsScreen } from './screens/MatchSettingsScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { SeriesScreen } from './screens/SeriesScreen';
import { NewRoundRobinScreen } from './screens/NewRoundRobinScreen';
import { RoundRobinScreen } from './screens/RoundRobinScreen';
import { SeriesSettingsScreen } from './screens/SeriesSettingsScreen';
import { AppearanceScreen } from './screens/AppearanceScreen';
import { DealerStyleScreen, HandOrderScreen, ScoreHeaderScreen, LedgerFontScreen, LedgerFormatScreen, MarkStyleScreen } from './screens/MarksScreen';
import { ChangelogScreen } from './screens/ChangelogScreen';
import { DisputesScreen, HowToScreen, RulesHelpScreen } from './screens/HelpScreens';
import { HomeScreenGuide } from './screens/HomeScreenGuide';
import { RoundRobinSeatingScreen } from './screens/RoundRobinSeatingScreen';
import { AppQrScreen } from './screens/AppQrScreen';
import { WordInputScreen } from './screens/WordInputScreen';
import { AchievementsHelpScreen } from './screens/AchievementsHelpScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { InviteScreen } from './screens/InviteScreen';
import { ShareScreen } from './screens/ShareScreen';
import { hasBackend } from './api';
import { inviteCode } from './invite';
import { useFullscreen } from './hooks/useFullscreen';
import { useWakeLock } from './hooks/useWakeLock';
import { useKeyboardOpen } from './hooks/useKeyboardOpen';

function useTheme() {
  const themeId = useStore((s) => s.themeId);
  const mode = useStore((s) => s.settings.colorScheme);
  const [tgTick, setTgTick] = useState(0);

  useEffect(() => {
    // Смена схемы Telegram (или системы в браузере): в «Авто» перекрашиваемся сразу; в «Светлой»/«Тёмной» схема
    // остаётся выбранной, но цвета шапки Telegram выставляем заново.
    const bump = () => setTgTick((n) => n + 1);
    tg?.onEvent('themeChanged', bump);
    const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : undefined;
    media?.addEventListener?.('change', bump);
    return () => {
      tg?.offEvent?.('themeChanged', bump);
      media?.removeEventListener?.('change', bump);
    };
  }, []);

  useEffect(() => {
    // Неготовая тема («скоро») или неизвестный id (например, удалённое «Зелёное сукно») — «Как в Telegram».
    const theme = activeTheme(themeId);
    const { scheme, tokens } = resolveTheme(theme, mode, { params: tg?.themeParams, scheme: systemScheme() });
    applyTheme(theme, tokens, scheme);
    paintTelegramChrome(tokens.bg);
  }, [themeId, mode, tgTick]);
}

/** Открыли по ссылке-приглашению (startapp=<код>) — сразу экран «Приглашение». Один раз за запуск; без сервера — нет. */
function useStartInvite() {
  useEffect(() => {
    if (!hasBackend()) return;
    const code = inviteCode(startParam());
    if (code) useStore.getState().go({ name: 'invite', code });
  }, []);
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
  useStartInvite();
  const haptics = useStore((s) => s.settings.haptics);
  useEffect(() => {
    setHapticsEnabled(haptics);
  }, [haptics]);

  const screen = useStore((s) => s.stack[s.stack.length - 1]!);
  useFullscreen();
  useKeyboardOpen(useStore((s) => s.stack.length + ':' + s.stack[s.stack.length - 1]?.name));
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
    case 'matchSettings':
      return <MatchSettingsScreen matchId={screen.matchId} />;
    case 'series':
      return <SeriesScreen seriesId={screen.seriesId} />;
    case 'newRoundRobin':
      return <NewRoundRobinScreen />;
    case 'roundRobin':
      return <RoundRobinScreen id={screen.id} />;
    case 'roundRobinSeating':
      return <RoundRobinSeatingScreen id={screen.id} layout={screen.layout} />;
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
    case 'homeScreenGuide':
      return <HomeScreenGuide />;
    case 'appQr':
      return <AppQrScreen />;
    case 'wordInput':
      return <WordInputScreen />;
    case 'profile':
      return <ProfileScreen />;
    case 'invite':
      return <InviteScreen code={screen.code} />;
    case 'share':
      return <ShareScreen entity={screen.entity} id={screen.id} />;
  }
}
