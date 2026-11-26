// Örnek diff için küçük bir renklendirici. Üründe editörün kendi renklendirmesi kullanılacak.
const TOKEN = /(\b(?:import|type|from|export|function|const|return|expect)\b)|('[^']*'|\b\d+(?:\.\d+)?\b)|(\b(?:Item|number)\b)|(\b[a-zA-Z_]\w*(?=\())/g;
const CLASS = ['tk-keyword', 'tk-value', 'tk-type', 'tk-call'];

function tokens(text: string) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    const group = match.slice(1).findIndex(Boolean);
    parts.push(text.slice(last, match.index), <span key={match.index} className={CLASS[group]}>{match[0]}</span>);
    last = match.index + match[0].length;
  }
  parts.push(text.slice(last));
  return parts;
}

/** `marks` içindeki parçalar satır içi değişiklik olarak vurgulanır. */
export function Code({ text, marks = [] }: { text: string; marks?: string[] }) {
  const parts: React.ReactNode[] = [];
  let rest = text;
  marks.forEach((mark, i) => {
    const at = rest.indexOf(mark);
    if (at < 0) return;
    parts.push(<span key={`b${i}`}>{tokens(rest.slice(0, at))}</span>, <mark key={`m${i}`}>{tokens(mark)}</mark>);
    rest = rest.slice(at + mark.length);
  });
  parts.push(<span key="rest">{tokens(rest)}</span>);
  return <code>{parts}</code>;
}
