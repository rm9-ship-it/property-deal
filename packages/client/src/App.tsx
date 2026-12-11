import { useApp } from './store';
import { Home } from './components/Home';
import { Lobby } from './components/Lobby';
import { Table } from './components/Table';

export function App() {
  const room = useApp((s) => s.room);
  const update = useApp((s) => s.update);
  const restoring = useApp((s) => s.restoring);
  const connected = useApp((s) => s.connected);
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);

  let screen;
  if (restoring && !room) screen = <div className="loading">Connecting…</div>;
  else if (!room) screen = <Home />;
  else if (room.status === 'lobby' || !update) screen = <Lobby room={room} />;
  else screen = <Table room={room} update={update} />;

  return (
    <>
      {!connected && !restoring && (
        <div className="offline-banner" role="alert">
          <span className="spinner" aria-hidden />
          Connection lost. Reconnecting… {room ? 'Your seat is kept for you.' : ''}
        </div>
      )}
      {screen}
      <div className="toasts" aria-live="assertive">
        {toasts.map((t) => (
          <button key={t.id} className={`toast toast-${t.kind}`} onClick={() => dismiss(t.id)}>
            {t.text}
          </button>
        ))}
      </div>
    </>
  );
}
