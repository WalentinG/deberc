import { useEffect, useState } from 'react';
import { tr } from '../i18n';
import { addToHomeScreen, checkHomeScreen, haptic, onTelegramEvent, type HomeScreenStatus } from '../telegram';
import { LinkButton } from './Button';
import { Row } from './List';

// Строка настроек «Добавить на главный экран» (Bot API 8.0+).
// Нет поддержки — строки нет; ярлык уже есть — «Уже на главном экране» без кнопки.

export function HomeScreenRow() {
  const [status, setStatus] = useState<HomeScreenStatus | null>(null);

  useEffect(() => {
    checkHomeScreen(setStatus);
    return onTelegramEvent('homeScreenAdded', () => {
      setStatus('added');
      haptic.success();
    });
  }, []);

  if (status === null || status === 'unsupported') return null;
  if (status === 'added') return <Row label={tr('Ярлык на главном экране')} value={tr('уже добавлен')} />;
  return (
    <Row
      label={tr('Ярлык на главном экране')}
      hint={tr('открывает приложение сразу в Telegram')}
      right={
        <LinkButton onClick={addToHomeScreen}>{tr('Добавить')}</LinkButton>
      }
    />
  );
}
