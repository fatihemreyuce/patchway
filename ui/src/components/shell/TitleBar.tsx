import { Minus, Search, Square, X } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useApp } from '../../state/app';
import { CHANGED_FILE_ID } from '../../state/sample';
import { Logo } from './Logo';

interface Item { label: string; hint?: string; run: () => void }

function Menu({ label, items }: { label: string; items: Item[] }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="menu-trigger">{label}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="menu-pop" align="start" sideOffset={4} onCloseAutoFocus={e => e.preventDefault()}>
          {items.map(item => (
            <DropdownMenu.Item key={item.label} className="menu-item" onSelect={item.run}>
              {item.label}<kbd>{item.hint}</kbd>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function TitleBar() {
  const app = useApp();
  return (
    <header className="titlebar">
      <div className="menubar">
        <button type="button" className="plain" onClick={() => app.setWelcome(true)} aria-label="Başlangıç ekranı">
          <Logo />
        </button>
        {!app.welcome && (
          <>
            <Menu label="Dosya" items={[
              { label: 'Yeni…', hint: 'Alt+Insert', run: () => app.setNodeDialog({ mode: 'new', nodeId: app.selectedId }) },
              { label: 'Projeyi kapat', run: () => app.setWelcome(true) },
            ]} />
            <Menu label="Görünüm" items={[
              { label: 'Ajan terminali', run: () => app.showAgent() },
              { label: 'Testler', run: () => app.setTab('tests') },
              { label: 'Komut paleti', hint: 'Ctrl+K', run: () => app.setPalette(true) },
            ]} />
            <Menu label="Çalıştır" items={[
              { label: 'Testi tekrar çalıştır', run: app.runTests },
              { label: 'Karar bekleyen göreve git', run: () => {
                const waiting = app.tasks.tasks.find(t => t.status === 'review');
                if (waiting) app.dispatch({ type: 'open', taskId: waiting.id });
                app.setSelectedId(CHANGED_FILE_ID);
              } },
            ]} />
          </>
        )}
      </div>
      <button type="button" className="command-trigger" onClick={() => app.setPalette(true)}>
        <Search size={14} aria-hidden="true" />
        {app.welcome ? 'Komut ara' : app.tree.name}
        <kbd>Ctrl+K</kbd>
      </button>
      {/* Pencere düğmeleri masaüstü kabuğunda gerçek olacak. */}
      <div className="window-controls" aria-hidden="true">
        <span><Minus size={15} /></span>
        <span><Square size={12} /></span>
        <span><X size={15} /></span>
      </div>
    </header>
  );
}
