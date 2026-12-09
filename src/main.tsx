import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initTelegram } from './telegram';
import { startCloudSync } from './cloud';
import './styles.css';

initTelegram();
// Облако Telegram — в фоне: интерфейс открывается сразу из localStorage.
startCloudSync();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
