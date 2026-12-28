import { useState } from 'react';
import { assignmentsApi } from '../api/endpoints';

/** Gardes déjà attribuées à une personne devenue indisponible, avec retrait en un clic. */
export default function ConflictAlert({ title, conflicts, onClose }) {
  const [list, setList] = useState(conflicts);
  const [releasing, setReleasing] = useState(false);

  const release = async () => {
    setReleasing(true);
    const left = [];
    for (const c of list) {
      try { await assignmentsApi.remove(c.assignment); }
      catch (e) { left.push({ ...c, error: e.message }); }
    }
    if (left.length === 0) { onClose(); return; }
    setList(left);
    setReleasing(false);
  };

  return (
    <div className="alert alert-error" role="alert">
      <div style={{fontWeight:600}}>{title} : {list.length} garde(s) déjà attribuée(s) sur cette période</div>
      <ul style={{paddingLeft:16,margin:'6px 0 10px',lineHeight:1.8}}>
        {list.map(c => <li key={c.assignment}>{c.shift_info}{c.error && ` — ${c.error}`}</li>)}
      </ul>
      <button className="btn btn-danger btn-sm" onClick={release} disabled={releasing}>
        {releasing ? 'Retrait…' : 'Retirer de ces gardes'}
      </button>{' '}
      <button className="btn btn-ghost btn-sm" onClick={onClose} disabled={releasing}>Garder ces affectations</button>
    </div>
  );
}
