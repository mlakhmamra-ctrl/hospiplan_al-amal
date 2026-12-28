const initials = (name) => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();

export function Avatar({ name }) {
  return <span className="avatar" aria-hidden="true">{initials(name)}</span>;
}

export default function Person({ name, sub }) {
  return (
    <span className="person">
      <Avatar name={name}/>
      <span><b>{name}</b>{sub && <small>{sub}</small>}</span>
    </span>
  );
}
