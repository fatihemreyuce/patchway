import { useEffect, useRef, type FormEvent } from 'react';
import { useApp } from '../../state/app';

export function TerminalView() {
  const { log, draft, setDraft, submitTask, terminalInput } = useApp();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollTo(0, box.current.scrollHeight); }, [log]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (submitTask(draft)) setDraft('');
  };

  return (
    <div className="terminal" ref={box}>
      <p><span className="muted">PS C:\projeler\sepet&gt;</span> claude</p>
      <p className="asked">cart testi kırılıyor, düzelt</p>
      <p className="reply">src/lib/cart.test.ts okundu</p>
      <p className="reply">src/lib/cart.ts düzenlendi <span className="plus">+2</span> <span className="minus">−2</span></p>
      <p className="reply">Adet çarpanı eksikti, ekledim. Yuvarlamayı da kuruşa göre düzelttim.</p>
      {log.map(line => <p key={line.id} className={line.kind === 'prompt' ? 'asked' : 'reply'}>{line.text}</p>)}
      <form className="prompt" onSubmit={submit}>
        <span aria-hidden="true">&gt;</span>
        <input ref={terminalInput} value={draft} onChange={e => setDraft(e.target.value)}
          aria-label="Ajana görev yaz" placeholder="Bir görev yaz ve Enter'a bas" autoComplete="off" />
      </form>
    </div>
  );
}
