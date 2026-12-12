import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { SharedBill } from './shared/SharedBill.jsx';
import { shareIdFromPath } from './lib/identity.js';

// Two pages, no router library needed:
//   /b/<shareId>  -> a shared group bill
//   anything else -> make a new bill
const shareId = shareIdFromPath(window.location.pathname);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {shareId ? <SharedBill shareId={shareId} /> : <App />}
  </StrictMode>,
);
