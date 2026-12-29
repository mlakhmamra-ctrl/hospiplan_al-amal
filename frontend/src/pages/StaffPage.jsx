import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { refApi, staffApi } from '../api/endpoints';
import FormModal, { CheckField, Field, SelectField } from '../components/FormModal';
import ListCard from '../components/ListCard';
import Person from '../components/Person';
import TeamToggle from '../components/TeamToggle';
import { useAuth } from '../hooks/useAuth';
import { useFetch } from '../hooks/useFetch';
import { useForm } from '../hooks/useForm';
import { useTeam } from '../hooks/useTeam';
import { matches, personName, rowsOf } from '../lib/rows';

const ROLE_COLOR = {
  'Médecin': 'badge-teal', 'IDE': 'badge-navy', 'Aide-Soignant': 'badge-amber',
  'Sage-Femme': 'badge-teal', 'Cadre de Santé': 'badge-navy',
};

/** Rôle, contrat et service d'un nouveau soignant ; retourne ce qui n'a pas pu être enregistré. */
async function saveInitialPost(staff, form) {
  const steps = [
    ['le rôle', form.role && (() => staffApi.addRole({ staff, role: form.role }))],
    ['le contrat', form.contract_type && (() => staffApi.addContract({
      staff, contract_type: form.contract_type, start_date: form.hire_date, workload_percent: form.workload_percent || 100 }))],
    ['le service', form.service && (() => staffApi.addService({ staff, service: form.service, start_date: form.hire_date }))],
  ];
  const failed = [];
  for (const [label, send] of steps) {
    if (send) await send().catch(() => failed.push(label));
  }
  return failed;
}

function InitialPost({ bind }) {
  const roles = useFetch(() => refApi.roles());
  const services = useFetch(() => refApi.services());
  const contracts = useFetch(() => refApi.contractTypes());
  return (
    <fieldset className="form-section">
      <legend>Affectation initiale</legend>
      <div className="grid-form" style={{ '--cols': '1fr 1fr' }}>
        <SelectField id="st-role" label="Rôle" empty="— Aucun —" options={rowsOf(roles.data)} {...bind('role')}/>
        <SelectField id="st-service" label="Service" empty="— Aucun —" options={rowsOf(services.data)} {...bind('service')}/>
        <SelectField id="st-contract" label="Type de contrat" empty="— Aucun —" options={rowsOf(contracts.data)} {...bind('contract_type')}/>
        <Field id="st-workload" label="Temps de travail (%)">
          <input id="st-workload" type="number" min={1} max={100} {...bind('workload_percent')}/>
        </Field>
      </div>
    </fieldset>
  );
}

function StaffModal({ staff, onClose, onSaved }) {
  const { form, bind } = useForm({
    first_name: staff?.first_name || '', last_name: staff?.last_name || '', email: staff?.email || '',
    phone: staff?.phone || '', hire_date: staff?.hire_date || '', is_active: staff?.is_active ?? true,
    role: '', service: '', contract_type: '', workload_percent: 100,
  });

  const submit = async () => {
    const { first_name, last_name, email, phone, hire_date, is_active } = form;
    const person = { first_name, last_name, email, phone, hire_date, is_active };
    if (staff) return staffApi.update(staff.id, person);
    const created = await staffApi.create(person);
    const failed = await saveInitialPost(created.data.id, form);
    if (failed.length) alert(`Soignant créé, mais impossible d'enregistrer : ${failed.join(', ')}.`);
    return created;
  };

  return (
    <FormModal title={staff ? 'Modifier le soignant' : 'Nouveau soignant'} submit={submit} onClose={onClose} onSaved={onSaved}>
      <div className="grid-form" style={{ '--cols': '1fr 1fr' }}>
        <Field id="st-first" label="Prénom"><input id="st-first" required maxLength={100} {...bind('first_name')}/></Field>
        <Field id="st-last" label="Nom"><input id="st-last" required maxLength={100} {...bind('last_name')}/></Field>
      </div>
      <Field id="st-email" label="Email"><input id="st-email" type="email" required placeholder="email@hospi.ma" {...bind('email')}/></Field>
      <div className="grid-form" style={{ '--cols': '1fr 1fr' }}>
        <Field id="st-phone" label="Téléphone (facultatif)"><input id="st-phone" maxLength={20} {...bind('phone')}/></Field>
        <Field id="st-hired" label="Date d'embauche"><input id="st-hired" type="date" required {...bind('hire_date')}/></Field>
      </div>
      {!staff && <InitialPost bind={bind}/>}
      <CheckField id="st-active" label="Soignant actif" {...bind('is_active', 'checked')}/>
    </FormModal>
  );
}

export default function StaffPage() {
  const { isAdmin } = useAuth();
  const { params: teamParams, ...scope } = useTeam();
  const { data, loading, error, reload } = useFetch(() => staffApi.list(teamParams), scope.team);
  // La recherche Ctrl+K ouvre la page avec ?q=nom
  const [params, setParams] = useSearchParams();
  const search = params.get('q') || '';
  const [limit, setLimit] = useState(50);
  const [modal, setModal] = useState(null);   // 'new' ou le soignant à modifier

  const shown = rowsOf(data).filter(s => matches(`${personName(s)} ${s.email}`, search));
  const remove = async (s) => {
    if (!confirm(`Supprimer ${personName(s)} ? Son planning et ses absences seront aussi supprimés.`)) return;
    try { await staffApi.remove(s.id); reload(); }
    catch (e) { alert(e.message); }
  };

  return (
    <div>
      {modal && (
        <StaffModal staff={modal === 'new' ? null : modal} onClose={() => setModal(null)}
          onSaved={() => { setModal(null); reload(); }}/>
      )}
      <div className="page-header">
        <div>
          <div className="page-title">Soignants</div>
          <div className="page-sub">{shown.length} soignants trouvés</div>
        </div>
        {isAdmin && <button className="btn btn-primary" onClick={() => setModal('new')}>+ Nouveau soignant</button>}
      </div>
      <TeamToggle {...scope}/>
      <div className="card" style={{ marginBottom: 16 }}>
        <input aria-label="Rechercher" placeholder="Rechercher par nom, prénom ou email…" value={search}
          onChange={e => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}/>
      </div>

      <ListCard loading={loading && !data} error={error} total={shown.length} shown={limit} onMore={() => setLimit(l => l + 100)} empty="Aucun soignant trouvé">
        <table className="hp-table">
          <thead><tr><th>Soignant</th><th>Rôles</th><th>Service</th><th>Contrat</th><th>Statut</th><th></th></tr></thead>
          <tbody>
            {shown.slice(0, limit).map(s => (
              <tr key={s.id}>
                <td data-label="Soignant"><Person name={personName(s)} sub={s.email}/></td>
                <td data-label="Rôles">
                  <div className="tag-row">{s.roles?.length ? s.roles.map(r => <span key={r} className={`badge ${ROLE_COLOR[r] || 'badge-gray'}`}>{r}</span>) : '—'}</div>
                </td>
                <td data-label="Service">{s.service || '—'}</td>
                <td data-label="Contrat">{s.active_contract ? `${s.active_contract.type} (${s.active_contract.workload_percent} %)` : '—'}</td>
                <td data-label="Statut"><span className={`badge ${s.is_active ? 'badge-teal' : 'badge-red'}`}>{s.is_active ? 'Actif' : 'Inactif'}</span></td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {isAdmin && (
                    <>
                      <button className="btn btn-ghost btn-sm" onClick={() => setModal(s)}>Modifier</button>{' '}
                      <button className="btn btn-danger btn-sm" onClick={() => remove(s)}>Suppr.</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ListCard>
    </div>
  );
}
