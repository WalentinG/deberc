import { useEffect, useState } from 'react';
import { tr } from '../i18n';
import { useStore } from '../store';
import { checkHomeScreen, onTelegramEvent, type HomeScreenStatus } from '../telegram';
import { Row } from './List';

// Строка настроек «На экран «Домой»» — открывает экран с кнопкой «Добавить» и инструкцией со скриншотами.
// Видна всегда: инструкция пригодится и там, где Telegram не умеет добавлять сам.

export function HomeScreenRow() {
  const go = useStore((s) => s.go);
  const [status, setStatus] = useState<HomeScreenStatus | null>(null);

  useEffect(() => {
    checkHomeScreen(setStatus);
    return onTelegramEvent('homeScreenAdded', () => setStatus('added'));
  }, []);

  return (
    <Row
      label={tr('Значок на экране «Домой»')}
      hint={status === 'added' ? tr('уже добавлен') : tr('открывает приложение сразу в Telegram')}
      onClick={() => go({ name: 'homeScreenGuide' })}
    />
  );
}
