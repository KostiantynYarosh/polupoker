import { createRoot } from 'react-dom/client';
import { App } from './App';
import { restoreOwn } from './own';
import '@fontsource-variable/golos-text';
import './styles.css';
import './combo.css';
import './kush.css';

// своя картинка лежит в браузере: достаём до первого кадра, чтобы в лобби не мелькала чужая
Promise.race([restoreOwn(), new Promise((r) => setTimeout(r, 600))]).then(() => createRoot(document.getElementById('root')!).render(<App />));
