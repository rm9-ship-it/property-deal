import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import { App } from './App';
import { unlockAudioOnGesture } from './fx/sound';
import { useApp } from './store';
import './styles.css';

unlockAudioOnGesture();

// Dev builds only: expose the store for console testing (stripped from production builds).
if (import.meta.env.DEV) (window as unknown as { __pd: typeof useApp }).__pd = useApp;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Honour the OS "reduce motion" setting: cards then jump instead of flying. */}
    <MotionConfig reducedMotion="user" transition={{ type: 'spring', stiffness: 420, damping: 34 }}>
      <App />
    </MotionConfig>
  </StrictMode>,
);
