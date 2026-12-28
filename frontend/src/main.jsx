import { StrictMode } from 'react';
import { createRoot }  from 'react-dom/client';
import App from './App.jsx';
import { applyTheme, currentTheme } from './lib/theme';
import './index.css';

applyTheme(currentTheme());

createRoot(document.getElementById('root')).render(
  <StrictMode><App /></StrictMode>
);
