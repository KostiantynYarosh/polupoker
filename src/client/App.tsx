import { useEffect, useState } from 'react';
import type { LogEntry, TableView } from '../shared/types';
import { socket } from './socket';
import { Lobby } from './Lobby';
import { Table } from './Table';

export function App() {
  const [view, setView] = useState<TableView | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [connected, setConnected] = useState(socket.connected);
  const [clockOffset, setClockOffset] = useState(0);
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);

  useEffect(() => {
    const onState = (v: TableView) => {
      setClockOffset(v.serverNow - Date.now());
      setView(v);
    };
    const onLog = (e: LogEntry) => setLog((l) => [...l.slice(-149), e]);
    const onLeft = () => { setView(null); setLog([]); };
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    socket.on('state', onState);
    socket.on('log', onLog);
    socket.on('logHistory', setLog);
    socket.on('left', onLeft);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);

    let tid = 0;
    const onToast = (e: Event) => {
      const id = ++tid, text = (e as CustomEvent<string>).detail;
      setToasts((t) => [...t, { id, text }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), Math.max(3500, 2000 + text.length * 65));
    };
    window.addEventListener('pp-toast', onToast);
    if (socket.connected) onConnect(); else socket.connect();
    return () => {
      socket.off('state', onState);
      socket.off('log', onLog);
      socket.off('logHistory', setLog);
      socket.off('left', onLeft);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      window.removeEventListener('pp-toast', onToast);
    };
  }, []);

  return (
    <>
      {view ? <Table view={view} log={log} clockOffset={clockOffset} /> : <Lobby connected={connected} />}
      {view && !connected && <div className="reconnect" role="alert">Связь потеряна, переподключаемся…</div>}
      <div className="toasts" role="status">
        {toasts.map((t) => <div key={t.id} className="toast">{t.text}</div>)}
      </div>
    </>
  );
}
