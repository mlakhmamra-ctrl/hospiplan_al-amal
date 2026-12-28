import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/client';
import { refApi } from '../api/endpoints';
import Icon from './Icon';

const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Recherche rapide (Ctrl+K) : pages, services et, pour les responsables, soignants. */
export default function CommandPalette({ pages, withStaff, onClose }) {
  const navigate = useNavigate();
  const [query, setQuery]   = useState('');
  const [index, setIndex]   = useState(0);
  const [others, setOthers] = useState(null);

  useEffect(() => {
    const rows = (r) => r.data.results || r.data;
    Promise.all([
      refApi.services().then(r => rows(r).map(s => ({ icon: 'calendar', kind: 'Gardes', label: s.name, to: `/gardes?service=${encodeURIComponent(s.name)}` }))),
      withStaff ? api.get('/staff/?page_size=2000').then(r => rows(r).map(s => {
        const name = `${s.first_name} ${s.last_name}`;
        return { icon: 'people', kind: 'Soignant', label: name, to: `/soignants?q=${encodeURIComponent(name)}` };
      })) : [],
    ]).then(lists => setOthers(lists.flat())).catch(() => setOthers([]));
  }, [withStaff]);

  const all = [...pages.map(p => ({ icon: p.icon, kind: 'Page', label: p.label, to: p.to })), ...(others || [])];
  const found = (query ? all.filter(r => plain(`${r.label} ${r.kind}`).includes(plain(query))) : all).slice(0, 8);
  const go = (row) => { if (row) { navigate(row.to); onClose(); } };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'Enter') { e.preventDefault(); go(found[index]); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setIndex(i => (i + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % Math.max(found.length, 1));
    }
  };

  return (
    <div className="modal-overlay palette-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Recherche" onKeyDown={onKeyDown}>
        <label className="palette-input">
          <Icon name="search"/>
          <input autoFocus value={query} aria-label="Rechercher"
            placeholder={withStaff ? 'Une page, un service, un soignant…' : 'Une page, un service…'}
            onChange={e => { setQuery(e.target.value); setIndex(0); }}/>
        </label>
        <ul>
          {found.map((r, i) => (
            <li key={`${r.to}-${i}`}>
              <button className={i === index ? 'on' : ''} onPointerMove={() => setIndex(i)} onClick={() => go(r)}>
                <Icon name={r.icon} size={18}/><span>{r.label}</span><small>{r.kind}</small>
              </button>
            </li>
          ))}
        </ul>
        {found.length === 0 && <p className="empty">{others ? `Aucun résultat pour « ${query} ».` : 'Chargement…'}</p>}
      </div>
    </div>
  );
}
