import { Bot, FlaskConical, SquareTerminal } from 'lucide-react';
import { Tabs } from 'radix-ui';
import { useApp, type BottomTab } from '../../state/app';
import { TerminalView } from './TerminalView';
import { TestsView } from './TestsView';

export function BottomPanel() {
  const { tab, setTab, tasks } = useApp();
  const failing = tasks.testAfter !== 'pass';
  return (
    <Tabs.Root className="bottom" value={tab} onValueChange={v => setTab(v as BottomTab)}>
      <Tabs.List className="bottom-tabs" aria-label="Alt panel">
        <Tabs.Trigger value="agent"><Bot size={14} />claude</Tabs.Trigger>
        <Tabs.Trigger value="powershell"><SquareTerminal size={14} />PowerShell</Tabs.Trigger>
        <Tabs.Trigger value="tests">
          <FlaskConical size={14} />Testler
          <span className={failing ? 'count' : 'count ok'}>{failing ? 1 : 8}</span>
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="agent" className="bottom-page"><TerminalView /></Tabs.Content>
      <Tabs.Content value="powershell" className="bottom-page">
        <div className="terminal">
          <p><span className="muted">PS C:\projeler\sepet&gt;</span> npm test</p>
          <p className="bad">FAIL src/lib/cart.test.ts &gt; adet toplama katılır</p>
          <p className="bad">expected 36, received 12</p>
          <p className="muted">Örnek çıktı. Gerçek kabuk masaüstü sürümünde gelecek.</p>
        </div>
      </Tabs.Content>
      <Tabs.Content value="tests" className="bottom-page"><TestsView /></Tabs.Content>
    </Tabs.Root>
  );
}
