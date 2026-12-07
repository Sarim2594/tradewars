import React from 'react';
import { createRoot } from 'react-dom/client';
import { ConvexAuthProvider } from '@convex-dev/auth/react';
import '@fontsource/geist-serif/latin-400.css';
import App from './App.jsx';
import { DEMO, MISSING_URL, api, convex } from './backend';
import './styles.css';

createRoot(document.getElementById('root')).render(
  DEMO ? <App /> : MISSING_URL ? (
    <div className="center">VITE_CONVEX_URL is not set. Run npx convex dev once in the project folder, then restart npm run dev.</div>
  ) : (
    <ConvexAuthProvider client={convex} api={api.auth}>
      <App />
    </ConvexAuthProvider>
  )
);
