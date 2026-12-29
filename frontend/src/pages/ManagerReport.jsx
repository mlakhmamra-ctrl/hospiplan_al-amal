import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { refApi } from '../api/endpoints';
import { Band, Kpi } from '../components/Band';
import { AreaChart, ColumnChart, Counts, Donut, LabelDonut, Legend, Tile, Treemap } from '../components/charts';
import FilterPanel, { ChoiceFilter, PickedFilter, SelectFilter } from '../components/FilterPanel';
import Person from '../components/Person';
import Timeline from '../components/Timeline';
import { useFetch } from '../hooks/useFetch';
import { addDays, dayLabel, hour, hoursOn, isoDay, parseDay, PERIODS, periodOfShift } from '../lib/dates';
import { applyFilters, bucketsOf, groupBy, isShort, number, percent, prepare, sum } from '../lib/report';

const PAGES = [['', "Vue d'ensemble"], ['jour', 'Journée de garde'], ['equipe', 'Équipe']];
const DAYS = [[7, '7 jours'], [28, '4 semaines'], [84, '12 semaines']];
const STATUS = [['short', 'À couvrir'], ['full', 'Couvertes']];
const MISSING = 'var(--bad)';
const REQUIRED = [['Places pourvues', 'var(--accent)'], ['Places requises', MISSING]];
const STATES = { valid: ['À jour', 'var(--accent)'], soon: ['À renouveler sous 60 jours', 'var(--night)'], expired: ['Expirées', MISSING] };
const short = (iso) => dayLabel(parseDay(iso), { day: 'numeric', month: 'short' });
const long = (iso) => dayLabel(parseDay(iso), { weekday: 'long', day: 'numeric', month: 'long' });
const plural = (n, word) => `${number(n)} ${word}${n > 1 ? 's' : ''}`;
// Une couleur fixe par service (ou par unité), quel que soit le filtre
const colorOf = (names, name) => `var(--series-${names.indexOf(name) % 7 + 1})`;

function Overview({ report, filters, toggle }) {
  const buckets = useMemo(() => bucketsOf(report.today, report.days), [report]);
  const all = useMemo(() => prepare(report.shifts, buckets), [report, buckets]);
  // Un seul service affiché : on descend au niveau des unités
  const place = report.services.length === 1 ? 'unit' : 'service';
  const placeName = place === 'unit' ? 'unité' : 'service';
  const places = useMemo(() => (place === 'service' ? report.services : [...new Set(all.map(s => s.unit))].sort()), [report, all, place]);
  const rows = applyFilters(all, filters);
  const missing = rows.filter(isShort);
  const rate = (list) => percent(list.length - list.filter(isShort).length, list.length);
  const covered = (list) => sum(list, s => Math.min(s.assigned, s.min));

  const chosen = buckets.list.filter(b => !filters.bucket || b.key === filters.bucket);
  const [first, last] = [chosen[0].days[0], chosen.at(-1).days.at(-1)];
  const absent = new Set(report.absences
    .filter(a => (!filters.service || a.service === filters.service) && a.start <= last && a.end >= first).map(a => a.staff)).size;

  const byBucket = groupBy(applyFilters(all, filters, 'bucket'), s => s.bucket);
  const trend = buckets.list.map(b => {
    const list = byBucket.get(b.key) || [], n = b.days.length;
    const uncovered = list.filter(isShort).length, required = sum(list, s => s.min) / n, filled = covered(list) / n;
    const label = report.days <= 7 ? `${dayLabel(parseDay(b.key), { weekday: 'short' })} ${parseDay(b.key).getDate()}` : short(b.key);
    return {
      key: b.key, label, title: buckets.byWeek ? `Semaine du ${short(b.key)}` : long(b.key),
      required, filled, value: uncovered,
      detail: `${number(filled, 1)} places pourvues sur ${number(required, 1)}${buckets.byWeek ? ' par jour' : ''}, ${plural(uncovered, 'garde')} à couvrir`,
    };
  });
  const groups = [...groupBy(applyFilters(all, filters, place), s => s[place])]
    .map(([key, list]) => ({ key, label: key, value: list.length, color: colorOf(places, key), short: list.filter(isShort).length, rate: rate(list), title: `${key} : ${plural(list.length, 'garde')}` }))
    .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
  const axis = { xTitle: buckets.byWeek ? 'Semaine du' : 'Jour', selected: filters.bucket, onSelect: (k) => toggle('bucket', k) };

  return (
    <>
      <div className="kpis kpis-6">
        <Kpi label="Gardes prévues" value={number(rows.length)}/>
        <Kpi label="Taux de couverture" value={rows.length ? number(rate(rows), 1) : '–'} unit={rows.length ? '%' : ''}/>
        <Kpi label="Gardes à couvrir" value={number(missing.length)} alert={missing.length > 0}/>
        <Kpi label="Places vides" value={number(sum(rows, s => s.min) - covered(rows))}/>
        <Kpi label="Heures planifiées" value={number(sum(rows, s => s.hours * s.assigned))}/>
        <Kpi label="Soignants absents" value={number(absent)}/>
      </div>
      <div className="tiles">
        <Tile title={buckets.byWeek ? 'Places pourvues et requises (moyenne par jour)' : 'Places pourvues et requises par jour'} className="w6" note={<Legend items={REQUIRED}/>}>
          <AreaChart rows={trend} series={[{ key: 'required', color: MISSING }, { key: 'filled', color: 'var(--accent)' }]} yTitle="Places" {...axis}/>
        </Tile>
        <Tile title={`Nombre de gardes par ${placeName}`} className="w6">
          <LabelDonut rows={groups} selected={filters[place]} onSelect={(k) => toggle(place, k)}/>
        </Tile>
        <Tile title={`Gardes à couvrir par ${buckets.byWeek ? 'semaine' : 'jour'}`} className="w6">
          <ColumnChart rows={trend} yTitle="Gardes" {...axis}/>
        </Tile>
        <Tile title={`Couverture par ${placeName}`} className="w6">
          <div className="table-scroll">
            <table className="report-table">
              <thead><tr><th className="first-cap">{placeName}</th><th className="num">Gardes</th><th className="num">À couvrir</th><th className="num">Couverture</th></tr></thead>
              <tbody>{groups.map(g => (
                <tr key={g.key} className={filters[place] && filters[place] !== g.key ? 'dim' : ''}>
                  <td><button className="cell-link" aria-pressed={filters[place] === g.key} onClick={() => toggle(place, g.key)}>{g.label}</button></td>
                  <td className="num">{number(g.value)}</td><td className="num">{number(g.short)}</td><td className="num">{number(g.rate, 1)} %</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </Tile>
        <Tile title="Détail des gardes à couvrir" className="w12" note={missing.length > 0 && `${number(missing.length)} au total`}>
          {missing.length === 0 ? <p className="empty">Aucune garde à couvrir dans cette sélection.</p> : (
            <div className="table-scroll">
              <table className="report-table">
                <thead><tr><th>Jour</th><th>Heure</th><th>Service</th><th>Unité</th><th>Moment</th><th className="num">Affectés</th><th className="num">Requis</th><th></th></tr></thead>
                <tbody>
                  {missing.slice(0, 60).map(s => (
                    <tr key={s.id}>
                      <td className="first-cap">{long(s.day)}</td><td>{hour(s.start)}</td><td>{s.service}</td><td>{s.unit}</td>
                      <td>{PERIODS[s.period].label}</td><td className="num">{s.assigned}</td><td className="num">{s.min}</td>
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
  const { data, error } = useFetch(() => refApi.report(days), days);
  const set = (changes) => setFilters(f => ({ ...f, ...changes }));
  const toggle = (key, value) => setFilters(f => ({ ...f, [key]: f[key] === value ? null : value }));

  if (error) return <div className="alert alert-error" role="alert">Impossible de charger le rapport : {error}</div>;
  if (!data) return <div className="skeleton" style={{ height: 520 }}/>;
  const overview = page === '';
  // Les autres pages ne se filtrent que par service
  const used = overview ? filters : { service: filters.service };
  const count = Object.values(used).filter(v => v != null).length;
  const units = [...new Set(data.shifts.filter(s => !filters.service || s.service === filters.service).map(s => s.unit))].sort();
  const same = (list) => list.map(v => [v, v]);

  return (
    <div className="report">
      <Band title={data.scope === 'service' ? data.services.join(', ') : 'Planning des gardes'}
        sub={page === 'jour' ? long(data.today) : `Du ${short(data.today)} au ${short(isoDay(addDays(parseDay(data.today), data.days - 1)))}`}/>
      <div className="report-tabs">
        <nav aria-label="Pages du rapport">
          {PAGES.map(([key, label]) => <button key={key} aria-current={page === key ? 'page' : undefined} onClick={() => setParams(key ? { page: key } : {})}>{label}</button>)}
        </nav>
      </div>
      <div className="report-body">
        <FilterPanel count={count} onClear={() => setFilters({})}>
          {page !== 'jour' && <ChoiceFilter title="Période" name="days" options={DAYS} value={days} onChange={(n) => { setDays(n); set({ bucket: null }); }}/>}
          {data.services.length > 1 && <SelectFilter title="Service" options={same(data.services)} value={filters.service} onChange={(service) => set({ service, unit: null })}/>}
          {overview && (
            <>
              <SelectFilter title="Unité" options={same(units)} value={filters.unit} onChange={(unit) => set({ unit })}/>
              <SelectFilter title="Moment" options={Object.entries(PERIODS).map(([k, p]) => [k, p.label])} value={filters.period} onChange={(period) => set({ period })}/>
              <SelectFilter title="État" options={STATUS} value={filters.state} onChange={(state) => set({ state })}/>
              {filters.bucket && <PickedFilter title={data.days > 31 ? 'Semaine du' : 'Jour'} text={short(filters.bucket)} onRemove={() => set({ bucket: null })}/>}
            </>
          )}
        </FilterPanel>
        <div className="report-main">
          {page === 'jour' ? <DutyDay filters={used}/> : page === 'equipe'
            ? <Team report={data} filters={used} toggle={toggle}/> : <Overview report={data} filters={used} toggle={toggle}/>}
        </div>
      </div>
    </div>
  );
}
