import { FAILING_TEST, TEST_NAMES } from '../../state/sample';
import type { TestResult } from '../../state/tasks';

export function TestStrip({ label, result }: { label: string; result: TestResult | null }) {
  const total = TEST_NAMES.length;
  const text = !result ? 'Henüz çalıştırılmadı'
    : result === 'pass' ? `${total} geçti` : `${total - 1} geçti, 1 başarısız`;
  return (
    <div className="strip">
      <span>{label}</span>
      {/* Sonuç değişince yamalar yeniden dikilir. */}
      <div className="cells" key={result ?? 'none'} data-empty={!result || undefined} aria-hidden="true">
        {TEST_NAMES.map((name, i) => (
          <em key={name} title={name} data-failed={(result === 'fail' && i === FAILING_TEST) || undefined}
            style={{ animationDelay: `${i * 45}ms` }} />
        ))}
      </div>
      <small>{text}</small>
    </div>
  );
}
