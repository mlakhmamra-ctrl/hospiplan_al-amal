import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { refApi } from '../api/endpoints';
import { Band, Kpi } from '../components/Band';
import { Counts, Donut, Legend, Matrix, RateLine, Tile, Treemap } from '../components/charts';
import Icon from '../components/Icon';
import Person from '../components/Person';
import Timeline from '../components/Timeline';
import { useFetch } from '../hooks/useFetch';
import { addDays, dayLabel, hour, hoursOn, isoDay, parseDay, PERIODS, periodOfShift } from '../lib/dates';
import { applyFilters, bucketsOf, groupBy, isShort, number, percent, prepare, sum } from '../lib/report';

const PAGES = [['', "Vue d'ensemble"], ['jour', 'Journée de garde'], ['equipe', 'Équipe']];
const DAYS = [[7, '7 jours'], [28, '4 semaines'], [84, '12 semaines']];
const MISSING = 'var(--bad)';
const WEEKDAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const STATES = { valid: ['À jour', 'var(--accent)'], soon: ['À renouveler sous 60 jours', 'var(--night)'], expired: ['Expirées', MISSING] };
const short = (iso) => dayLabel(parseDay(iso), { day: 'numeric', month: 'short' });
const long = (iso) => dayLabel(parseDay(iso), { weekday: 'long', day: 'numeric', month: 'long' });

function Overview({ report, filters, toggle }) {
  const buckets = useMemo(() => bucketsOf(report.today, report.days), [report]);
  const all = useMemo(() => prepare(report.shifts, buckets), [report, buckets]);
  // Un seul service affiché : on descend au niveau des unités
  const place = report.services.length === 1 ? 'unit' : 'service';
  const rows = applyFilters(all, filters);
  const missing = rows.filter(isShort);
  const absences = report.absences.filter(a => !filters.service || a.service === filters.service);
  const absentOn = (days) => new Set(absences.filter(a => a.start <= days.at(-1) && a.end >= days[0]).map(a => a.staff)).size;
  const chosen = buckets.list.filter(b => !filters.bucket || b.key === filters.bucket);
  const absent = absentOn([chosen[0].days[0], chosen.at(-1).days.at(-1)]);

  const bucketTitle = (b) => (buckets.byWeek ? `Semaine du ${short(b.key)}` : long(b.key));
  const byBucket = groupBy(applyFilters(all, filters, 'bucket'), s => s.bucket);
  const rate = (list) => (list.length ? percent(list.length - list.filter(isShort).length, list.length) : null);
  const detail = (list) => (list.length ? `${number(rate(list), 1)} % : ${list.length - list.filter(isShort).length} couvertes sur ${list.length}` : 'Aucune garde');
  const dayTitle = (key) => { const d = parseDay(key); return `${dayLabel(d, { weekday: 'short' })} ${d.getDate()}`; };
  const trend = buckets.list.map(b => {
    const list = byBucket.get(b.key) || [];
    return { key: b.key, title: bucketTitle(b), value: rate(list), detail: detail(list), label: report.days <= 7 ? dayTitle(b.key) : short(b.key) };
  });
  const byPeriod = groupBy(applyFilters(all, filters, 'period'), s => s.period);
  const groups = [...groupBy(applyFilters(all, filters, place), s => s[place])].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const areas = groups.map(([key, list]) => {
    const n = list.filter(isShort).length;
    return { key, label: key, value: list.length, note: n ? `${n} à couvrir` : '', title: `${key} : ${list.length} gardes, dont ${n} à couvrir` };
  });
  // Sur 7 jours : un jour par colonne ; au-delà : moyenne par jour de la semaine
  const week = report.days <= 7;
  const columns = week ? buckets.list.map(b => dayTitle(b.key)) : WEEKDAYS;
  const cells = (list) => columns.map((name, i) => {
    const part = list.filter(s => (week ? s.bucket === buckets.list[i].key : (parseDay(s.day).getDay() + 6) % 7 === i));
    return { value: rate(part), title: `${name} : ${detail(part)}` };
  });
  const matrix = [...groups.map(([key, list]) => ({ key, label: key, cells: cells(list) })), { key: '__total', label: 'Total', total: true, cells: cells(rows) }];

  return (
    <>
      <div className="kpis kpis-5">
        <Kpi label="Taux de couverture" value={number(rate(rows) || 0, 1)} unit="%"/>
        <Kpi label="Gardes prévues" value={number(rows.length)}/>
        <Kpi label="Gardes à couvrir" value={number(missing.length)} alert={missing.length > 0}/>
        <Kpi label="Heures planifiées" value={number(sum(rows, s => s.hours * s.assigned))} unit="h"/>
        <Kpi label="Soignants absents" value={number(absent)}/>
      </div>
      <div className="tiles">
        <Tile title={buckets.byWeek ? 'Taux de couverture par semaine' : 'Taux de couverture par jour'} className="w8">
          <RateLine rows={trend} selected={filters.bucket} onSelect={(k) => toggle('bucket', k)}/>
        </Tile>
        <Tile title="Répartition des gardes" className="w4">
          <Donut unit="gardes" selected={filters.period} onSelect={(k) => toggle('period', k)}
            rows={Object.entries(PERIODS).map(([key, p]) => ({ key, label: p.label, value: byPeriod.get(key)?.length || 0, color: `var(--${key})` }))}/>
        </Tile>
        <Tile title={place === 'unit' ? 'Gardes par unité' : 'Gardes par service'} className="w5">
          <Treemap rows={areas} selected={filters[place]} onSelect={(k) => toggle(place, k)}/>
        </Tile>
        <Tile title={`Taux de couverture par ${place === 'unit' ? 'unité' : 'service'} et par jour`} className="w7">
          <Matrix rows={matrix} columns={columns} corner={place === 'unit' ? 'Unité' : 'Service'} selected={filters[place]} onSelect={(k) => toggle(place, k)}/>
        </Tile>
        <Tile title="Gardes à couvrir" className="w12" note={missing.length > 0 && `${number(missing.length)} au total`}>
          {missing.length === 0 ? <p className="empty">Toutes les gardes de cette sélection sont couvertes.</p> : (
            <div className="table-scroll">
              <table className="report-table">
                <thead><tr><th>Jour</th><th>Heure</th><th>Service</th><th>Unité</th><th>Moment</th><th>Affectés</th><th>Requis</th><th></th></tr></thead>
                <tbody>
                  {missing.slice(0, 60).map(s => (
                    <tr key={s.id}>
                      <td className="first-cap">{long(s.day)}</td><td>{hour(s.start)}</td><td>{s.service}</td><td>{s.unit}</td>
                      <td>{PERIODS[s.period].label}</td><td>{s.assigned}</td><td>{s.min}</td>
                      <td><Link to={`/gardes?date=${s.day}&service=${encodeURIComponent(s.service)}`}>Ouvrir</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {missing.length > 60 && <p className="empty">Les 60 premières sont affichées. Filtrez pour réduire la liste.</p>}
            </div>
          )}
        </Tile>
      </div>
    </>
  );
}

function Team({ report, filters, toggle }) {
  const own = (rows, except) => rows.filter(r => except || !filters.service || r.service === filters.service);
  const tally = (rows, key) => [...groupBy(rows, r => r[key])].map(([k, list]) => ({ key: k, label: k || 'Sans service', value: sum(list, r => r.count ?? 1) }))
    .sort((a, b) => b.value - a.value);
  const certs = (state) => sum(own(report.certifications).filter(c => c.state === state), c => c.count);
  const absences = own(report.absences);
  const now = absences.filter(a => a.start <= report.today && a.end >= report.today);
  const headcount = sum(own(report.staff), s => s.count);

  return (
    <>
      <div className="kpis">
        <Kpi label="Soignants actifs" value={number(headcount)}/>
        <Kpi label="Absents aujourd'hui" value={number(new Set(now.map(a => a.staff)).size)}/>
        <Kpi label="Certifications expirées" value={number(certs('expired'))} alert={certs('expired') > 0} to="/certifications?statut=expired"/>
        <Kpi label="Certifications à renouveler sous 60 jours" value={number(certs('soon'))} to="/certifications?statut=soon"/>
      </div>
      <div className="tiles">
        <Tile title="Soignants par service" className="w5">
          <Treemap rows={tally(report.staff, 'service').map(r => ({ ...r, title: `${r.label} : ${number(r.value)} soignants` }))} selected={filters.service} onSelect={(k) => toggle('service', k)}/>
        </Tile>
        <Tile title="Certifications" className="w4">
          <Donut unit="au total" rows={Object.entries(STATES).map(([key, [label, color]]) => ({ key, label, color, value: certs(key) }))}/>
        </Tile>
        <Tile title="Soignants par rôle" className="w3"><Counts rows={tally(own(report.roles), 'role')}/></Tile>
        <Tile title="Absences par motif" className="w3"><Counts rows={tally(absences, 'type')} empty="Aucune absence sur cette période."/></Tile>
        <Tile title="Absences de la période" className="w9" note={`${absences.length} au total`}>
          <div className="table-scroll">
            <table className="report-table">
              <thead><tr><th>Soignant</th><th>Service</th><th>Motif</th><th>Début</th><th>Fin</th></tr></thead>
              <tbody>{absences.slice(0, 60).map(a => (
                <tr key={a.id}><td><Person name={a.name}/></td><td>{a.service || '–'}</td><td>{a.type}</td><td>{short(a.start)}</td><td>{short(a.end)}</td></tr>
              ))}</tbody>
            </table>
            {absences.length === 0 && <p className="empty">Aucune absence sur cette période.</p>}
          </div>
        </Tile>
      </div>
    </>
  );
}

function DutyDay({ filters }) {
  const { data, error } = useFetch(() => refApi.dashboard());
  if (error) return <div className="alert alert-error" role="alert">{error}</div>;
  if (!data) return <div className="skeleton" style={{ height: 420 }}/>;
  const shifts = data.today_shifts.filter(s => !filters.service || s.service === filters.service);
  const now = new Date();
  const active = shifts.filter(s => new Date(s.start) <= now && new Date(s.end) > now);
  const gaps = shifts.filter(s => s.assigned < s.min_staff);
  const units = [...groupBy(shifts, s => `${s.service}/${s.care_unit}`)].map(([key, list]) => ({
    key, label: list[0].care_unit, sub: list[0].service,
    bars: list.map(s => {
      const lack = s.min_staff - s.assigned;
      return {
        ...hoursOn(data.duty_day, s.start, s.end), id: s.id, period: periodOfShift(s), missing: lack > 0,
        text: lack > 0 ? `manque ${lack}` : `${s.assigned} en poste`,
        title: `${s.care_unit}, de ${hour(s.start)} à ${hour(s.end)} : ${s.assigned} affecté(s) pour ${s.min_staff} requis`,
        to_: `/gardes?date=${s.start.slice(0, 10)}&service=${encodeURIComponent(s.service)}`,
      };
    }),
  }));
  return (
    <>
      <div className="kpis">
        <Kpi label="En poste maintenant" value={number(sum(active, s => s.assigned))}/>
        <Kpi label="Unités ouvertes" value={number(units.length)}/>
        <Kpi label="Gardes du jour" value={number(shifts.length)}/>
        <Kpi label="À couvrir" value={number(gaps.length)} alert={gaps.length > 0}/>
      </div>
      <div className="tiles">
        <Tile title={`De 7 h à 7 h, ${long(data.duty_day)}`} className="w12"
          note={<Legend items={[...Object.entries(PERIODS).map(([k, p]) => [p.label, `var(--${k})`]), ['À couvrir', MISSING]]}/>}>
          <Timeline rows={units} label="Unité" nowIn="all"/>
          {units.length === 0 && <p className="empty">Aucune garde sur cette journée.</p>}
        </Tile>
      </div>
    </>
  );
}

/** Administrateur : tout l'hôpital. Cadre : les services qu'il dirige. */
export default function ManagerReport() {
  const [params, setParams] = useSearchParams();
  const page = params.get('page') || '';
  const [days, setDays] = useState(7);
  const [filters, setFilters] = useState({});
  const { data, error } = useFetch(() => refApi.report(days), [days]);
  const toggle = (key, value) => setFilters(f => ({ ...f, [key]: f[key] === value ? null : value }));
  const active = Object.entries(filters).filter(([, v]) => v != null);

  if (error) return <div className="alert alert-error" role="alert">Impossible de charger le rapport : {error}</div>;
  if (!data) return <div className="skeleton" style={{ height: 520 }}/>;
  const names = { period: (v) => PERIODS[v].label, bucket: (v) => (data.days > 31 ? `Semaine du ${short(v)}` : long(v)) };

  return (
    <div className="report">
      <Band title={data.scope === 'service' ? data.services.join(', ') : 'Planning des gardes'}
        sub={page === 'jour' ? long(data.today) : `Du ${short(data.today)} au ${short(isoDay(addDays(parseDay(data.today), data.days - 1)))}`}
        actions={(
          <div className="band-actions">
            {data.services.length > 1 && (
              <select aria-label="Service" value={filters.service || ''} onChange={e => setFilters(f => ({ ...f, service: e.target.value || null }))}>
                <option value="">Tous les services</option>
                {data.services.map(s => <option key={s}>{s}</option>)}
              </select>
            )}
            {page !== 'jour' && (
              <select aria-label="Période" value={days} onChange={e => { setDays(Number(e.target.value)); setFilters(f => ({ ...f, bucket: null })); }}>
                {DAYS.map(([n, text]) => <option key={n} value={n}>{text}</option>)}
              </select>
            )}
          </div>
        )}/>
      <div className="report-tabs">
        <nav aria-label="Pages du rapport">
          {PAGES.map(([key, label]) => <button key={key} aria-current={page === key ? 'page' : undefined} onClick={() => setParams(key ? { page: key } : {})}>{label}</button>)}
        </nav>
        {active.length > 0 && (
          <div className="filters" aria-live="polite">
            {active.filter(([k]) => page === '' || k === 'service').map(([k, v]) => <button key={k} onClick={() => toggle(k, v)} aria-label={`Retirer le filtre ${names[k]?.(v) || v}`}>{names[k]?.(v) || v}<Icon name="close" size={14}/></button>)}
          </div>
        )}
      </div>
      {page === 'jour' ? <DutyDay filters={filters}/> : page === 'equipe'
        ? <Team report={data} filters={filters} toggle={toggle}/> : <Overview report={data} filters={filters} toggle={toggle}/>}
    </div>
  );
}
