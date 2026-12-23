import { ReactNode, useEffect, useRef, useState } from 'react';
import { diffDays, num, toNum } from './lib/model';

const PATHS: Record<string, string> = {
  dnes: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  trenink: 'M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11',
  metriky: 'M4 19V5M4 19h16M8 15l3.5-4 3 2.5L19 8',
  zdravi: 'M12 20s-7-4.4-7-9.6A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.4C19 15.6 12 20 12 20z',
  vice: 'M5 12h.01M12 12h.01M19 12h.01',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  x: 'M6 6l12 12M18 6L6 18',
  pause: 'M9 5v14M15 5v14',
  karta: 'M4 6h16v12H4zM12 9v6M9 12h6',
  alert: 'M12 4 2.5 20h19zM12 10v4M12 17h.01',
  file: 'M7 3h7l4 4v14H7zM14 3v4h4',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  prev: 'M15 5l-7 7 7 7',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01',
};

export function Icon({ n, size = 24 }: { n: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={n === 'vice' ? 3 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[n]} />
    </svg>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    addEventListener('keydown', k);
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    document.body.style.overflow = 'hidden'; // stránka pod oknem se neposouvá
    return () => {
      removeEventListener('keydown', k);
      document.body.style.overflow = '';
      before?.focus?.();
    };
  }, []);
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

// Číselné pole s českou desetinnou čárkou.
export function Num({
  value,
  onChange,
  label,
  placeholder,
  range,
  className = 'inp numeric',
}: {
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  label: string;
  placeholder?: string;
  range?: [number, number]; // mimo rozsah se nic neuloží a pole zčervená (75 místo 7,5)
  className?: string;
}) {
  const [text, setText] = useState(num(value, 2));
  useEffect(() => {
    if (toNum(text) !== (value ?? null)) setText(num(value, 2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const n = toNum(text);
  const bad = !!range && n != null && (n < range[0] || n > range[1]);
  return (
    <input
      className={className}
      inputMode="decimal"
      aria-invalid={bad || undefined}
      aria-label={label}
      placeholder={placeholder}
      value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setText(e.target.value);
        const v = toNum(e.target.value);
        if (v == null || !range || (v >= range[0] && v <= range[1])) onChange(v);
      }}
    />
  );
}

export function Check({
  done,
  title,
  desc,
  onToggle,
  off,
}: {
  done: boolean;
  title: string;
  desc?: string;
  onToggle?: () => void;
  off?: boolean;
}) {
  return (
    <button
      className={'row' + (done ? ' is-done' : '') + (off ? ' off' : '')}
      role="checkbox"
      aria-checked={done}
      disabled={!onToggle}
      onClick={onToggle}
    >
      <span className="box">{off ? <Icon n="pause" size={16} /> : <Icon n="check" size={18} />}</span>
      <span className="grow">
        <span className="t">{title}</span>
        {desc && <span className="d" style={{ display: 'block' }}>{desc}</span>}
      </span>
    </button>
  );
}

export function Bar({ value, max }: { value: number; max: number }) {
  const p = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className={'bar' + (p >= 1 ? ' full' : '')} role="progressbar" aria-valuenow={Math.round(p * 100)} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ transform: `scaleX(${p})` }} />
    </div>
  );
}

// Stupnice na jedno klepnutí. Nezapsáno a nula vypadají jinak, opětovné klepnutí zápis zruší.
export function Scale({ label, value, min = 0, max = 10, ends, onChange }: {
  label: string; value: number | undefined; min?: number; max?: number; ends?: [string, string]; onChange: (v: number | undefined) => void;
}) {
  const all = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  return (
    <div className="scale" role="group" aria-label={label}>
      <p className="scale-h">
        {label} {value != null ? <b>{value}</b> : <span className="muted small">nezapsáno</span>}
      </p>
      <div className="scale-row" style={{ gridTemplateColumns: `repeat(${all.length}, 1fr)` }}>
        {all.map((n) => (
          <button key={n} aria-pressed={value === n} aria-label={`${label}: ${n}`} className={value != null && n < value ? 'under' : ''}
            onClick={() => onChange(value === n ? undefined : n)}>
            {n}
          </button>
        ))}
      </div>
      {ends && <p className="scale-ends"><span>{ends[0]}</span><span>{ends[1]}</span></p>}
    </div>
  );
}

const dm = (s: string) => `${+s.slice(8)}. ${+s.slice(5, 7)}.`;

// Čára v čase. Vodorovná osa jde podle data, takže týden bez zápisu je vidět jako mezera.
// Klepnutí nebo přejetí prstem ukáže hodnotu daného dne.
export function Chart({ points, target, unit = '', range, height = 120 }: {
  points: { x: string; y: number }[];
  target?: number;
  unit?: string;
  range?: [number, number]; // pevná svislá osa, jinak podle hodnot
  height?: number;
}) {
  const [pick, setPick] = useState<number | null>(null);
  if (points.length < 2) return <p className="muted small" style={{ marginTop: 10 }}>Graf se ukáže po druhém zápisu.</p>;
  const W = 320, H = height, L = 4, R = 46, T = 14, B = 18;
  const ys = points.map((p) => p.y).concat(target != null ? [target] : []);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (range) [lo, hi] = range;
  else {
    if (lo === hi) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.12;
    lo -= pad; hi += pad;
  }
  const from = points[0].x;
  const span = Math.max(1, diffDays(from, points[points.length - 1].x));
  const X = (i: number) => L + (diffDays(from, points[i].x) / span) * (W - L - R);
  const Y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(' ');
  const last = points.length - 1;
  const cur = pick != null && points[pick] ? pick : last;
  const p = points[cur];
  const find = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    points.forEach((_, i) => { if (Math.abs(X(i) - x) < Math.abs(X(best) - x)) best = i; });
    setPick(best);
  };
  const near = target != null && Math.abs(Y(target) - Y(p.y)) < 13;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" style={{ touchAction: 'pan-y' }}
      aria-label={`Vývoj od ${dm(from)} do ${dm(points[last].x)}, poslední hodnota ${num(points[last].y)} ${unit}`}
      onPointerDown={find} onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && find(e)} onPointerLeave={() => setPick(null)}>
      {range && [lo, (lo + hi) / 2, hi].map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="var(--line)" strokeWidth="1" />
        </g>
      ))}
      {target != null && (
        <>
          <line x1={L} x2={W - R} y1={Y(target)} y2={Y(target)} stroke="var(--done)" strokeWidth="1.5" strokeDasharray="4 4" />
          <text x={W - R + 6} y={Y(target) + (near ? (Y(target) > Y(p.y) ? 14 : -6) : 4)}>cíl {num(target, 0)}</text>
        </>
      )}
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {points.length <= 16 && points.map((q, i) => <circle key={i} cx={X(i)} cy={Y(q.y)} r="2.5" fill="var(--accent)" />)}
      {pick != null && <line x1={X(cur)} x2={X(cur)} y1={T - 4} y2={H - B} stroke="var(--muted)" strokeWidth="1" />}
      <circle cx={X(cur)} cy={Y(p.y)} r="5" fill="var(--accent)" stroke="var(--surface)" strokeWidth="2" />
      <text className="val" x={pick != null ? Math.min(Math.max(X(cur), 34), W - 34) : W - R + 6} y={pick != null ? 9 : Y(p.y) + 4}
        textAnchor={pick != null ? 'middle' : 'start'}>
        {pick != null ? `${dm(p.x)} ${num(p.y)} ${unit}` : num(p.y)}
      </text>
      <text x={L} y={H - 2}>{dm(from)}</text>
      <text x={W - R} y={H - 2} textAnchor="end">{dm(points[last].x)}</text>
    </svg>
  );
}

export const go = (path: string) => (location.hash = path);
