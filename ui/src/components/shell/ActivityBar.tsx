import { Files, FlaskConical, GitBranch, Search, type LucideIcon } from 'lucide-react';
import { useApp } from '../../state/app';
import { Hint } from './Hint';

export function ActivityBar() {
  const app = useApp();
  const items: { label: string; Icon: LucideIcon; active?: boolean; badge?: number; run?: () => void }[] = [
    { label: 'Dosyalar', Icon: Files, active: true },
    { label: 'Ara', Icon: Search, run: () => app.setPalette(true) },
    { label: 'Kaynak kontrolü (henüz yok)', Icon: GitBranch, badge: 1 },
    { label: 'Testler', Icon: FlaskConical, run: () => app.setTab('tests') },
  ];
  return (
    <nav className="activity" aria-label="Görünümler">
      {items.map(({ label, Icon, active, badge, run }) => (
        <Hint key={label} label={label} side="right">
          <button type="button" className={active ? 'on' : ''} onClick={run} aria-label={label} aria-disabled={!active && !run}>
            <Icon size={21} strokeWidth={1.6} />
            {badge ? <span className="badge">{badge}</span> : null}
          </button>
        </Hint>
      ))}
    </nav>
  );
}
