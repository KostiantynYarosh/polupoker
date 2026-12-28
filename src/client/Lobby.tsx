import { ImagePlus, LoaderCircle } from 'lucide-react';
import { useRef, useState, type CSSProperties } from 'react';
import { CHOICES, initialChoice } from './avatars';
import { Avatar, Wordmark } from './components';
import { addOwn, ensureOwn, ownId } from './own';
import { emit, load, save } from './socket';

/** Ровные ряды без сиротливой последней ячейки */
const cols = (count: number, max: number) => Math.ceil(count / Math.ceil(count / max));

export function Lobby({ connected }: { connected: boolean }) {
  const invited = useRef(new URLSearchParams(location.search).get('room')?.toUpperCase().slice(0, 4) ?? '').current;
  const [name, setName] = useState(load('pp-name'));
  const [character, setCharacter] = useState(() => initialChoice(load('pp-char')));
  const [code, setCode] = useState(invited);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field: 'name' | 'code' | 'form'; text: string } | null>(null);
  const [own, setOwn] = useState(ownId);
  const [loading, setLoading] = useState(false);
  const [picError, setPicError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  const go = async (event: 'createRoom' | 'joinRoom') => {
    if (!name.trim()) { setError({ field: 'name', text: 'Без ника за стол не пустят' }); nameRef.current?.focus(); return; }
    if (event === 'joinRoom' && code.trim().length < 4) { setError({ field: 'code', text: 'В коде стола четыре буквы' }); codeRef.current?.focus(); return; }
    setError(null);
    save('pp-name', name.trim());
    save('pp-char', character);
    setBusy(true);
    await ensureOwn(character).catch(() => { /* сядет с картинкой бота, играть это не мешает */ });
    const res = await emit(event, { name, character, code });
    setBusy(false);
    if (!res.ok) return setError({ field: event === 'joinRoom' ? 'code' : 'form', text: res.error });
    history.replaceState(null, '', `?room=${res.code}`);
  };

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setPicError('');
    setLoading(true);
    try {
      const id = await addOwn(file);
      setOwn(id);
      setCharacter(id);
    } catch (e) {
      setPicError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };
  const tiles = own ? [{ id: own, label: 'Твоя картинка' }, ...CHOICES] : CHOICES;

  const off = busy || loading || !connected;
  const create = (
    <button type="button" className={`btn btn-lg ${invited ? '' : 'btn-white'}`} disabled={off} onClick={() => go('createRoom')}>
      {invited ? 'Создать свой стол' : 'Создать стол'}
    </button>
  );

  return (
    <div className="lobby">
      <section className="lobby-form">
        <h1><Wordmark /></h1>
        <p className="lobby-lead">Техасский холдем для своих.</p>

        <form onSubmit={(e) => { e.preventDefault(); go(code.trim() ? 'joinRoom' : 'createRoom'); }}>
          <label className="field">
            <span>Ник</span>
            <input ref={nameRef} className="input input-lg" value={name} maxLength={16} placeholder="Кто ты, воин?" autoComplete="nickname"
              aria-invalid={error?.field === 'name'} onChange={(e) => { setName(e.target.value); setError(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(code.trim() ? 'joinRoom' : 'createRoom'); } }} />
          </label>

          {!invited && create}
          <div className="join">
            <input ref={codeRef} className="input input-lg input-code" value={code} maxLength={4} placeholder="Код" aria-label="Код стола"
              autoComplete="off" spellCheck={false} aria-invalid={error?.field === 'code'}
              onChange={(e) => { setCode(e.target.value.toUpperCase()); setError(null); }} />
            <button type="submit" className={`btn btn-lg ${invited ? 'btn-white' : ''}`} disabled={off || !code.trim()}>
              {invited ? 'Сесть за стол' : 'Войти по коду'}
            </button>
          </div>
          {invited && create}
          <p className="lobby-note" role="status">
            {error ? <span className="is-error">{error.text}</span> : !connected ? 'Подключаемся к серверу…' : ''}
          </p>
        </form>
      </section>

      <section className="lobby-cast" aria-label="Аватарка">
        <div className="cast-stage">
          <Avatar key={character} character={character} />
          {picError && <p className="cast-error" role="alert">{picError}</p>}
        </div>
        <div className="cast-row" role="group" aria-label="Выбор аватарки" style={{ '--cols': cols(tiles.length + 1, 12), '--cols-sm': cols(tiles.length + 1, 6) } as CSSProperties}>
          <button type="button" className="cast-add" disabled={loading || !connected} title="Фото или гифка с твоего устройства, гифка до 8 МБ" onClick={() => fileRef.current?.click()}>
            {loading ? <LoaderCircle className="is-spinning" /> : <ImagePlus />}
            <span>{loading ? 'Гружу' : own ? 'Другая' : 'Своя'}</span>
          </button>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp" hidden aria-label="Своя картинка"
            onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
          {tiles.map((c) => (
            <button key={c.id} type="button" aria-pressed={c.id === character} aria-label={c.label} className="cast-pick" onClick={() => { setCharacter(c.id); setPicError(''); }}>
              <Avatar character={c.id} tight />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
