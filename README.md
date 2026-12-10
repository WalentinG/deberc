# Deberts Notes

Telegram Mini App для ведения счёта в деберц / клабор.

- Режим 2 на 2, клаборные правила (до 501 / 1001), бэйты, висяк, лыжа, белла, комбинации.
- Быстрый ввод сдачи: вводишь очки одной команды — вторая считается сама (162 − x).
- Темы оформления, по умолчанию — как в Telegram.

```bash
npm install
npm run dev
npm test
```

Как считаются очки — [docs/RULES.md](docs/RULES.md). Что в MVP — [docs/SPEC.md](docs/SPEC.md).
Для AI-агентов — [CLAUDE.md](CLAUDE.md).

**Сервер (аккаунты, синхронизация, общий доступ):** запуск по шагам — [ЗАПУСК.md](ЗАПУСК.md), подробности — [server/README.md](server/README.md).

## Подключение к Telegram

1. Включить GitHub Pages: Settings → Pages → Source: **GitHub Actions**. После пуша в `main`
   приложение будет на `https://walenting.github.io/deberc/`.
2. В @BotFather: создать бота → `/newapp` (или Bot Settings → Configure Mini App) → указать этот URL.
