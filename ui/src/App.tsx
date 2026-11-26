import { Toaster } from 'sonner';
import { Tooltip } from 'radix-ui';
import { BottomPanel } from './components/bottom/BottomPanel';
import { EditorArea } from './components/editor/EditorArea';
import { NodeDialog } from './components/explorer/NodeDialog';
import { ProjectPanel } from './components/explorer/ProjectPanel';
import { CommandPalette } from './components/overlays/CommandPalette';
import { Welcome } from './components/overlays/Welcome';
import { ActivityBar } from './components/shell/ActivityBar';
import { StatusBar } from './components/shell/StatusBar';
import { TitleBar } from './components/shell/TitleBar';
import { TasksPanel } from './components/tasks/TasksPanel';
import { AppProvider, useApp } from './state/app';

function Workbench() {
  const { welcome } = useApp();
  return (
    <div className="app">
      <TitleBar />
      {welcome ? <Welcome /> : (
        <>
          <div className="work">
            <ActivityBar />
            <ProjectPanel />
            <main className="center">
              <EditorArea />
              <BottomPanel />
            </main>
            <TasksPanel />
          </div>
          <StatusBar />
        </>
      )}
      <CommandPalette />
      <NodeDialog />
      {/* Terminali ve görev panelini kapatmayacak yerde durur. */}
      <Toaster theme="dark" position="bottom-right" visibleToasts={1} offset={{ right: 360, bottom: 302 }} />
    </div>
  );
}

export function App() {
  return (
    <Tooltip.Provider delayDuration={300}>
      <AppProvider>
        <Workbench />
      </AppProvider>
    </Tooltip.Provider>
  );
}
