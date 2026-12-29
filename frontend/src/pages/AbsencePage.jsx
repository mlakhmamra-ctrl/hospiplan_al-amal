import { useState } from 'react';
import { absencesApi, refApi } from '../api/endpoints';
import ConflictAlert from '../components/ConflictAlert';
import FormModal, { CheckField, Field, SelectField } from '../components/FormModal';
import ListCard from '../components/ListCard';
import Person from '../components/Person';
import TeamToggle from '../components/TeamToggle';
import { useAuth } from '../hooks/useAuth';
import { useFetch } from '../hooks/useFetch';
import { useForm } from '../hooks/useForm';
import { useEditableStaff, useTeam } from '../hooks/useTeam';
import { parseDay, shortDate, today } from '../lib/dates';
import { matches, rowsOf } from '../lib/rows';

const TYPE_COLOR = {
  'Congé Annuel': 'badge-teal', 'Maladie': 'badge-red', 'Formation': 'badge-navy',
  'Congé Maternité': 'badge-amber', 'Congé Paternité': 'badge-amber', 'Accident du Travail': 'badge-red',
};
const endOf = (a) => a.actual_end_date || a.expected_end_date;
const daysOf = (a) => Math.round((parseDay(endOf(a)) - parseDay(a.start_date)) / 86400000) + 1;

function AbsenceModal({ staff, onClose, onSaved }) {
  const types = useFetch(() => refApi.absenceTypes());
  const { form, bind } = useForm({ staff: '', absence_type: '', start_date: '', expected_end_date: '', is_planned: true });
  return (
    <FormModal title="Déclarer une absence" action="Déclarer" submit={() => absencesApi.create(form)} onClose={onClose} onSaved={onSaved}>
      <SelectField id="ab-staff" label="Soignant" required options={staff} {...bind('staff')}/>
      <SelectField id="ab-type" label="Type d'absence" required options={rowsOf(types.data)} {...bind('absence_type')}/>
      <div className="grid-form" style={{ '--cols': '1fr 1fr' }}>
        <Field id="ab-start" label="Date de début"><input id="ab-start" type="date" required {...bind('start_date')}/></Field>
        <Field id="ab-end" label="Fin prévisionnelle"><input id="ab-end" type="date" required min={form.start_date} {...bind('expected_end_date')}/></Field>
      </div>
      <CheckField id="ab-planned" label="Absence planifiée" {...bind('is_planned', 'checked')}/>
    </FormModal>
  );
}

function AbsenceRow({ absence: a, onRemove }) {
  return (
    <tr>
      <td data-label="Soignant"><Person name={a.staff_name}/></td>
      <td data-label="Type"><span className={`badge ${TYPE_COLOR[a.absence_type_name] || 'badge-gray'}`}>{a.absence_type_name}</span></td>
      <td data-label="Début">{shortDate(a.start_date)}</td>
      <td data-label="Fin">{shortDate(endOf(a))}</td>
      <td data-label="Durée">{daysOf(a)} j</td>
      <td data-label="Nature"><span className={`badge ${a.is_planned ? 'badge-navy' : 'badge-amber'}`}>{a.is_planned ? 'Planifiée' : 'Imprévue'}</span></td>
      <td style={{ textAlign: 'right' }}>{onRemove && <button className="btn btn-danger btn-sm" onClick={() => onRemove(a)}>Suppr.</button>}</td>
    </tr>
  );
}

export default function AbsencePage() {
  const { isManager } = useAuth();
  const { params, ...scope } = useTeam();
  const { staff, canEdit } = useEditableStaff();
  const { data, loading, error, reload } = useFetch(() => absencesApi.list(params), scope.team);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const [conflicts, setConflicts] = useState(null);   // absence enregistrée malgré des gardes déjà attribuées

  const saved = (absence) => {
    setAdding(false); reload();
    setConflicts(absence.conflicts?.length ? absence : null);
  };
  const remove = async (a) => {
    if (!confirm(`Supprimer l'absence de ${a.staff_name} ?`)) return;
    try { await absencesApi.remove(a.id); reload(); }
    catch (e) { alert(e.message); }
  };

  const day = today();
  const shown = rowsOf(data).filter(a => matches(a.staff_name || '', search));
  const groups = [
    ['En cours', shown.filter(a => a.start_date <= day && endOf(a) >= day)],
    ['À venir', shown.filter(a => a.start_date > day)],
    ['Passées', shown.filter(a => endOf(a) < day)],
  ];

  return (
    <div>
      {adding && <AbsenceModal staff={staff} onClose={() => setAdding(false)} onSaved={saved}/>}
      {conflicts && <ConflictAlert key={conflicts.id} title={conflicts.staff_name} conflicts={conflicts.conflicts} onClose={() => setConflicts(null)}/>}

      <div className="page-header">
        <div>
          <div className="page-title">{isManager ? 'Absences' : 'Mes absences'}</div>
          <div className="page-sub">{groups[0][1].length} en cours, {shown.length} au total</div>
        </div>
        {isManager && <button className="btn btn-primary" onClick={() => setAdding(true)}>+ Déclarer une absence</button>}
      </div>
      <TeamToggle {...scope}/>
      {isManager && (
        <div className="card" style={{ marginBottom: 16 }}>
          <input aria-label="Rechercher" placeholder="Filtrer par soignant…" value={search} onChange={e => setSearch(e.target.value)}/>
        </div>
      )}

      <ListCard loading={loading && !data} error={error} total={shown.length} empty="Aucune absence trouvée">
        <table className="hp-table">
          <thead><tr><th>Soignant</th><th>Type</th><th>Début</th><th>Fin</th><th>Durée</th><th>Nature</th><th></th></tr></thead>
          {groups.filter(([, rows]) => rows.length > 0).map(([title, rows]) => (
            <tbody key={title}>
              <tr><td colSpan={7} className="group-row">{title} ({rows.length})</td></tr>
              {rows.map(a => <AbsenceRow key={a.id} absence={a} onRemove={canEdit(a.staff) ? remove : null}/>)}
            </tbody>
          ))}
        </table>
      </ListCard>
    </div>
  );
}
