import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './auth/AuthContext.jsx';
import { ToastProvider } from './components/Toast.jsx';
import './styles.css';
import './site.css';
import './brands.css';
import { BRAND } from './brand.js';

// Brand-specific colours, fonts and layouts hang off this attribute.
document.documentElement.dataset.brand = BRAND.key;
document.title = `${BRAND.name} | Sea and air freight with live tracking`;
if (BRAND.key === 'b') document.querySelector('link[rel="icon"]')?.setAttribute('href', '/favicon-b.png');

createRoot(document.getElementById('root')).render(
  <BrowserRouter><ToastProvider><AuthProvider><App /></AuthProvider></ToastProvider></BrowserRouter>,
);
