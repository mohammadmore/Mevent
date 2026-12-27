import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { AuthProvider } from './lib/AuthContext';
import { installAuthFetch } from './lib/authFetch';
import { ToastContainer } from './components/ToastContainer';
import { DialogHost } from './lib/dialog';
import { registerServiceWorker } from './lib/pwa';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installErrorReporting } from './lib/errorReporting';

installErrorReporting();
installAuthFetch();
registerServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary full>
      <AuthProvider>
        <App />
        <ToastContainer />
        <DialogHost />
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>,
);
