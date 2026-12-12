import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initTelegram } from './telegram';
import { startCloudSync } from './cloud';
import { startAccount } from './api';
import { startAnalytics } from './analytics/wire';
import './styles/index.css';

initTelegram();
// Облако Telegram — в фоне: интерфейс открывается сразу из localStorage.
startCloudSync();
// Вход на сервер (если он настроен в сборке) — тоже в фоне; без сервера ничего не делает.
startAccount();
// Анонимная статистика (docs/ANALYTICS.md): без ключей в сборке — ничего не делает.
startAnalytics();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
