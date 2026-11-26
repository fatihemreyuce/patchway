import '@fontsource/familjen-grotesk/latin-ext-400.css';
import '@fontsource/familjen-grotesk/latin-ext-600.css';
import '@fontsource/familjen-grotesk/latin-ext-700.css';
import '@fontsource/familjen-grotesk/latin-400.css';
import '@fontsource/familjen-grotesk/latin-600.css';
import '@fontsource/familjen-grotesk/latin-700.css';
import '@fontsource/spline-sans-mono/latin-ext-400.css';
import '@fontsource/spline-sans-mono/latin-400.css';
import '@fontsource/spline-sans-mono/latin-500.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/base.css';
import './styles/workbench.css';
import './styles/explorer.css';
import './styles/panels.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
