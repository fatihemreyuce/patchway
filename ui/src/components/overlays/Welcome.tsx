import { CircleCheck, CircleDashed, FolderOpen, ShieldCheck } from 'lucide-react';
import { useApp } from '../../state/app';

const STEPS = [
  { title: 'Görev ver', text: 'Terminale yaz' },
  { title: 'İncele', text: 'Tut veya geri al' },
  { title: 'Doğrula', text: 'Testi tekrar çalıştır' },
];
// Örnek liste. Gerçek algılama masaüstü arka ucunda yapılacak.
const AGENTS = [
  { name: 'Claude Code', command: 'claude', found: true },
  { name: 'Codex', command: 'codex', found: true },
  { name: 'Antigravity', command: 'agy', found: false },
];
const PROJECTS = [
  { name: 'sepet-uygulamasi', path: 'C:\\projeler\\sepet' },
  { name: 'blog', path: 'C:\\projeler\\blog' },
];

export function Welcome() {
  const { setWelcome } = useApp();
  return (
    <main className="welcome">
      <div>
        <h1>Ajan yazar.<br />Neyin kalacağına sen karar verirsin.</h1>
        <p className="lead">Terminalde istediğin ajanla çalış. Patchway her işi kaydeder, gösterir ve doğrular.</p>
        <ol className="way">
          {STEPS.map(step => <li key={step.title}>{step.title}<small>{step.text}</small></li>)}
        </ol>
        <button type="button" className="button primary large" onClick={() => setWelcome(false)}>
          <FolderOpen size={16} />Klasör aç
        </button>
        <section className="recent">
          <h2>Son projeler</h2>
          {PROJECTS.map(p => (
            <button key={p.name} type="button" onClick={() => setWelcome(false)}>{p.name}<code>{p.path}</code></button>
          ))}
        </section>
      </div>
      <section className="agents">
        <h2>Bu bilgisayardaki ajanlar</h2>
        <ul>
          {AGENTS.map(agent => (
            <li key={agent.name} data-found={agent.found}>
              {agent.found ? <CircleCheck size={18} /> : <CircleDashed size={18} />}
              <div><b>{agent.name}</b><code>{agent.command}</code></div>
              <span>{agent.found ? 'Bulundu' : 'Bulunamadı'}</span>
            </li>
          ))}
        </ul>
        <p><ShieldCheck size={15} />Giriş her ajanın kendi terminalinde yapılır. Patchway şifre veya anahtar saklamaz.</p>
      </section>
    </main>
  );
}
