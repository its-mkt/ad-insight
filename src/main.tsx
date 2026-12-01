import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import '@its-mkt/its-ui/style.css'; // its-ui 기본 스타일을 먼저 — 아래 프로젝트 스타일이 덮어쓴다
import './styles/main.scss';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
