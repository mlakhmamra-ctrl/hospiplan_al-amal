/** Dessins de l'accueil. `mood` : 0 tout va bien, 1 il manque un peu de monde, 2 il en manque beaucoup. */

const MOUTH = ['M38 60q12 13 24 0', 'M41 65h18', 'M40 68q10-10 20 0'];

export function Face({ mood, className }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <path d="M14 100c2-20 18-26 36-26s34 6 36 26z" fill="#0f6cbd"/>
      <circle cx="50" cy="50" r="29" fill="#ffe2c4"/>
      <path d="M22 38c4-22 52-22 56 0-16-6-40-6-56 0z" fill="#fff" stroke="#bcd3e6" strokeWidth="2"/>
      <path d="M50 22v11M44.5 27.5h11" stroke="#e66c37" strokeWidth="4"/>
      <g fill="#1f2a37"><circle cx="40" cy="51" r="3.5"/><circle cx="60" cy="51" r="3.5"/></g>
      <path d={MOUTH[mood]} fill="none" stroke="#1f2a37" strokeWidth="3.5" strokeLinecap="round"/>
      {mood === 0 && <g fill="#ffb999"><circle cx="32" cy="59" r="4"/><circle cx="68" cy="59" r="4"/></g>}
      {mood === 2 && <path d="M82 34c5 7 6 13 0 13s-5-6 0-13z" fill="#5fb0ee"/>}
    </svg>
  );
}

const CLOUD = 'M26 62a13 13 0 0 1 1-26 18 18 0 0 1 34-3 15 15 0 0 1 11 29z';
const RAYS = <g stroke="#ffc83d" strokeWidth="5" strokeLinecap="round">{[0, 45, 90, 135, 180, 225, 270, 315].map(a => <path key={a} d="M48 10v7" transform={`rotate(${a} 48 42)`}/>)}</g>;

export function Weather({ mood }) {
  return (
    <svg viewBox="0 0 96 84" aria-hidden="true">
      {mood === 0 && <>{RAYS}<circle cx="48" cy="42" r="18" fill="#ffc83d"/></>}
      {mood === 1 && <><circle cx="64" cy="28" r="16" fill="#ffc83d"/><path d={CLOUD} fill="#c3d3e1"/></>}
      {mood === 2 && <><path d={CLOUD} fill="#8296aa"/><path d="M32 68l-4 10M48 68l-4 10M64 68l-4 10" stroke="#2f8fee" strokeWidth="5" strokeLinecap="round"/></>}
    </svg>
  );
}

/** Moment d'une garde, ou maison pour un jour de repos. */
export function Moment({ period }) {
  return (
    <svg viewBox="0 0 96 84" aria-hidden="true">
      {period === 'morning' && <>{RAYS}<circle cx="48" cy="42" r="18" fill="#ffc83d"/><path d="M8 52h80v32H8z" fill="var(--surface)"/><path d="M14 54h68" stroke="#e66c37" strokeWidth="5" strokeLinecap="round"/></>}
      {period === 'afternoon' && <>{RAYS}<circle cx="48" cy="42" r="18" fill="#ffc83d"/></>}
      {period === 'night' && <><path d="M62 60A26 26 0 1 1 44 14a22 22 0 0 0 18 46z" fill="#6f8fc0"/><g fill="#ffc83d"><circle cx="66" cy="22" r="3.5"/><circle cx="78" cy="38" r="2.5"/></g></>}
      {!period && <><path d="M24 40v32h48V40z" fill="#c3d3e1"/><path d="M16 44 48 16l32 28z" fill="#0f6cbd"/><path d="M42 72V54h12v18z" fill="#fff"/></>}
    </svg>
  );
}

/** Bonhommes : bleus pour les personnes prévues, en pointillé pour les places vides. */
export function Crowd({ present, needed }) {
  return (
    <span className="crowd" role="img" aria-label={`${present} sur ${needed}`}>
      {Array.from({ length: Math.max(needed, present) }, (_, i) => (
        <svg key={i} viewBox="0 0 32 40" className={i < present ? 'here' : 'vacant'}>
          <circle cx="16" cy="11" r="7"/><path d="M4 37c0-11 5-15 12-15s12 4 12 15z"/>
        </svg>
      ))}
    </span>
  );
}
