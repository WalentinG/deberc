import { useEffect, useState } from 'react';
import { PrimaryButton } from '../components/Button';
import { MarkIcon } from '../components/marks/Mark';
import { Screen, TopBar } from '../components/Screen';
import { tr } from '../i18n';
import { track } from '../analytics';
import { addToHomeScreen, checkHomeScreen, haptic, onTelegramEvent, type HomeScreenStatus } from '../telegram';

/** Шаги со скриншотами (iPhone, Safari). Картинки — public/help/, личное на них замазано. */
const STEPS: { text: string; img?: string }[] = [
  { text: 'Нажмите «Добавить» выше. Telegram откроет в браузере страницу «Добавьте Klabor Notes на экран «Домой»».', img: 'help/home-1-page.jpg' },
  { text: 'Нажмите «Поделиться» в нижней панели браузера. Не видно панели — нажмите на адресную строку и выберите «Поделиться» в меню.', img: 'help/home-2-menu.jpg' },
  { text: 'Пролистайте список вниз и выберите «Добавить на экран «Домой»».', img: 'help/home-3-share.jpg' },
  { text: 'Проверьте название и нажмите «Добавить» вверху справа.', img: 'help/home-4-add.jpg' },
  { text: 'Готово: на экране телефона появится значок Klabor — он открывает приложение сразу в Telegram.' },
];

/** «На экран «Домой»»: вверху — кнопка «Добавить» (Telegram 8.0+), ниже — как это сделать по шагам, со скриншотами. */
export function HomeScreenGuide() {
  const [status, setStatus] = useState<HomeScreenStatus | null>(null);
  useEffect(() => {
    checkHomeScreen(setStatus);
    return onTelegramEvent('homeScreenAdded', () => {
      setStatus('added');
      haptic.success();
    });
  }, []);
  const canAdd = status === 'missed' || status === 'unknown';

  return (
    <Screen>
      <TopBar title={tr('На экран «Домой»')} />
      <div className="card home-guide__top">
        <span className="brand home-guide__icon" aria-hidden="true">
          <MarkIcon kind="bella" style="fill" size={30} />
        </span>
        <div className="home-guide__text">
          <b>{tr('Klabor — одним касанием')}</b>
          <span className="muted small">{tr('Значок на экране телефона открывает приложение сразу в Telegram.')}</span>
        </div>
        {status === 'added' ? (
          <div className="home-guide__done">{tr('Значок уже на экране «Домой»')}</div>
        ) : canAdd ? (
          <PrimaryButton
            onClick={() => {
              track('home_screen_add');
              addToHomeScreen();
            }}
          >{tr('Добавить')}</PrimaryButton>
        ) : (
          <div className="muted small">{tr('Откройте приложение в Telegram — там появится кнопка «Добавить». Или сделайте по шагам ниже.')}</div>
        )}
      </div>

      <div className="label">{tr('Как добавить на iPhone')}</div>
      <ol className="home-guide__steps">
        {STEPS.map((s, i) => (
          <li key={i} className="card home-guide__step">
            <div className="home-guide__step-head">
              <span className="home-guide__num">{i + 1}</span>
              <span>{tr(s.text)}</span>
            </div>
            {s.img && <img className="home-guide__img" src={s.img} alt={tr(s.text)} loading="lazy" />}
          </li>
        ))}
      </ol>
      <div className="muted small">{tr('На Android Telegram добавляет значок сам — после «Добавить» подтвердите в окне телефона.')}</div>
    </Screen>
  );
}
