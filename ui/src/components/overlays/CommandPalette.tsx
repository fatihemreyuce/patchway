import { Command } from 'cmdk';
import { FilePlus, FlaskConical, Home, ListChecks, Play, SquareTerminal } from 'lucide-react';
import { useEffect } from 'react';
import { useApp } from '../../state/app';

export function CommandPalette() {
  const app = useApp();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && ['k', 'p'].includes(event.key.toLowerCase())) {
        event.preventDefault();
        app.setPalette(true);
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [app.setPalette]);

  const waiting = app.tasks.tasks.find(t => t.status === 'review');
  const commands = [
    { label: 'Testi tekrar çalıştır', group: 'Çalıştır', Icon: Play, run: app.runTests },
    { label: 'Testleri göster', group: 'Görünüm', Icon: FlaskConical, run: () => app.setTab('tests') },
    { label: 'Ajan terminalini göster', group: 'Görünüm', Icon: SquareTerminal, run: () => app.showAgent() },
    { label: 'Karar bekleyen göreve git', group: 'Görevler', Icon: ListChecks,
      run: () => waiting && app.dispatch({ type: 'open', taskId: waiting.id }) },
    { label: 'Yeni dosya veya klasör', group: 'Dosya', Icon: FilePlus,
      run: () => app.setNodeDialog({ mode: 'new', nodeId: app.selectedId }) },
    { label: 'Başlangıç ekranını aç', group: 'Proje', Icon: Home, run: () => app.setWelcome(true) },
  ];

  return (
    <Command.Dialog open={app.palette} onOpenChange={app.setPalette} label="Komut paleti"
      overlayClassName="overlay" contentClassName="dialog palette">
      <Command.Input className="field" placeholder="Komut ara" />
      <Command.List>
        <Command.Empty className="dialog-text">Eşleşen komut yok.</Command.Empty>
        {commands.map(({ label, group, Icon, run }) => (
          <Command.Item key={label} onSelect={() => {
            app.setPalette(false);
            if (group !== 'Proje') app.setWelcome(false);
            run();
          }}>
            <Icon size={15} />{label}<span>{group}</span>
          </Command.Item>
        ))}
      </Command.List>
    </Command.Dialog>
  );
}
