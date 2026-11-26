import { CircleCheck, CircleX, SendHorizontal } from 'lucide-react';
import { useApp } from '../../state/app';
import { FAILING_TEST, TEST_NAMES } from '../../state/sample';

export function TestsView() {
  const { tasks, showAgent } = useApp();
  const failing = tasks.testAfter !== 'pass';
  return (
    <div className="tests">
      <ul>
        {TEST_NAMES.map((name, i) => {
          const failed = failing && i === FAILING_TEST;
          return (
            <li key={name} data-failed={failed || undefined}>
              {failed ? <CircleX size={14} aria-label="Başarısız" /> : <CircleCheck size={14} aria-label="Geçti" />}
              {name}
            </li>
          );
        })}
      </ul>
      <div className="test-detail">
        <h3>{failing ? TEST_NAMES[FAILING_TEST] : 'Tüm testler geçti'}</h3>
        <pre>{failing ? 'Beklenen: 36\nGelen:    12\nsrc/lib/cart.test.ts' : 'Önce: 7 geçti, 1 başarısız\nSonra: 8 geçti (örnek)'}</pre>
        {failing && (
          <button type="button" className="button primary"
            onClick={() => showAgent('şu test kırılıyor: adet toplama katılır (beklenen 36, gelen 12)')}>
            <SendHorizontal size={14} />Hatayı ajana gönder
          </button>
        )}
      </div>
    </div>
  );
}
