import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { refApi } from '../api/endpoints';
import { Band, Kpi, Slicer } from '../components/Band';
import { Area, Bars, Columns, Donut, Gauge, Legend, Matrix, Tile } from '../components/charts';
import Icon from '../components/Icon';
import Person from '../components/Person';
import Timeline from '../components/Timeline';
import { useFetch } from '../hooks/useFetch';
import { addDays, dayLabel, hour, hoursOn, isoDay, parseDay, PERIODS, periodOfShift } from '../lib/dates';
import { applyFilters, bucketsOf, groupBy, isShort, number, percent, prepare, sum } from '../lib/report';

const PAGES = [['', "Vue d'ensemble"], ['jour', 'Journée de garde'], ['equipe', 'Équipe']];
const DAYS = [[7, '7 jours'], [28, '4 semaines'], [84, '12 semaines']];
const WEEKDAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const COVERED = 'var(--accent)', MISSING = 'var(--bad)';
const STATES = { valid: ['Valides', 'var(--accent)'], soon: ['Expirent sous 60 jours', 'var(--morning)'], expired: ['Expirées', 'var(--bad)'] };
const short = (iso) => dayLabel(parseDay(iso), { day: 'numeric', month: 'short' });
const long = (iso) => dayLabel(parseDay(iso), { weekday: 'long', day: 'numeric', month: 'long' });

function Overview({ report, filters, toggle }) {
  const buckets = useMemo(() => bucketsOf(report.today, report.days), [report]);
  const all = useMemo(() => prepare(report.shifts, buckets), [report, buckets]);
  // Un seul service affiché : on descend au niveau des unités
  const place = report.services.length === 1 ? 'unit' : 'service';
  const rows = applyFilters(all, filters);
  const missing = rows.filter(isShort);
  const inBuckets = (list, value) => { const g = groupBy(list, s => s.bucket); return buckets.list.map(b => value(g.get(b.key) || [], b)); };

  const absences = report.absences.filter(a => !filters.service || a.service === filters.service);
  const absentOn = (days) => new Set(absences.filter(a => a.start <= days.at(-1) && a.end >= days[0]).map(a => a.staff)).size;
  const chosen = buckets.list.filter(b => !filters.bucket || b.key === filters.bucket);
  const absent = absentOn([chosen[0].days[0], chosen.at(-1).days.at(-1)]);

  const bucketTitle = (b) => (buckets.byWeek ? `Semaine du ${short(b.key)}` : long(b.key));
  const columns = inBuckets(applyFilters(all, filters, 'bucket'), (list, b) => {
    const n = list.filter(isShort).length;
    const d = parseDay(b.key);
    return {
      key: b.key, title: bucketTitle(b), note: n || '',
      label: buckets.byWeek ? short(b.key) : report.days <= 7 ? `${dayLabel(d, { weekday: 'short' })} ${d.getDate()}` : d.getDate(),
      parts: [{ name: 'à couvrir', value: n, color: MISSING }, { name: 'couvertes', value: list.length - n, color: COVERED }],
    };
  });
  const periods = groupBy(applyFilters(all, filters, 'period'), s => s.period);
  const places = [...groupBy(applyFilters(all, filters, place), s => s[place])];
  const shortBy = places.map(([key, list]) => ({
    key, label: key, value: list.filter(isShort).length, title: `${key} : ${list.filter(isShort).length} à couvrir sur ${list.length}`,
  })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));

  const cells = (list) => WEEKDAYS.map((name, i) => {
    const day = list.filter(s => s.weekday === i), n = day.filter(isShort).length;
    return { value: day.length ? percent(day.length - n, day.length) : null, title: day.length ? `${name} : ${day.length - n} couvertes sur ${day.length}` : `${name} : aucune garde` };
  });
  const matrix = [
    ...places.sort(([a], [b]) => a.localeCompare(b)).map(([key, list]) => ({ key, label: key, cells: cells(list) })),
    { key: '__total', label: 'Total', total: true, cells: cells(rows) },
  ];

  return (
    <>
      <div className="kpis">
        <Kpi label="Taux de couverture" value={number(percent(rows.length - missing.length, rows.length), 1)} unit="%"
          trend={inBuckets(rows, l => percent(l.length - l.filter(isShort).length, l.length))}/>
        <Kpi label="Gardes à couvrir" value={number(missing.length)} alert={missing.length > 0} trend={inBuckets(rows, l => l.filter(isShort).length)}/>
        <Kpi label="Gardes planifiées" value={number(rows.length)} trend={inBuckets(rows, l => l.length)}/>
        <Kpi label="Heures de travail" value={number(sum(rows, s => s.hours * s.assigned))} unit="h" trend={inBuckets(rows, l => sum(l, s => s.hours * s.assigned))}/>
        <Kpi label="Soignants par garde" value={number(rows.length ? sum(rows, s => s.assigned) / rows.length : 0, 1)}
          trend={inBuckets(rows, l => (l.length ? sum(l, s => s.assigned) / l.length : 0))}/>
        <Kpi label="Soignants absents" value={number(absent)} trend={buckets.list.map(b => absentOn(b.days))}/>
      </div>
      <div className="tiles">
        <Tile title="Couverture des gardes" className="w3">
          <Gauge value={percent(rows.length - missing.length, rows.length)} label="de gardes couvertes">
            <span><b>{number(rows.length - missing.length)}</b> couvertes</span>
            <span className={missing.length ? 'bad' : ''}><b>{number(missing.length)}</b> à couvrir</span>
          </Gauge>
        </Tile>
        <Tile title={buckets.byWeek ? 'Gardes par semaine' : 'Gardes par jour'} className="w6"
          note={<Legend items={[['Couvertes', COVERED], ['À couvrir', MISSING]]}/>}>
          <Columns rows={columns} selected={filters.bucket} onSelect={(k) => toggle('bucket', k)}/>
        </Tile>
        <Tile title="Répartition des gardes" className="w3">
          <Donut unit="gardes" selected={filters.period} onSelect={(k) => toggle('period', k)}
            rows={Object.entries(PERIODS).map(([key, p]) => ({ key, label: p.label, value: periods.get(key)?.length || 0, color: `var(--${key})` }))}/>
        </Tile>
        <Tile title={place === 'unit' ? 'À couvrir par unité' : 'À couvrir par service'} className="w3">
          <Bars rows={shortBy} color={MISSING} selected={filters[place]} onSelect={(k) => toggle(place, k)}/>
        </Tile>
        <Tile title="Taux de couverture par jour de la semaine" className="w6">
          <Matrix rows={matrix} columns={WEEKDAYS} corner={place === 'unit' ? 'Unité' : 'Service'} selected={filters[place]} onSelect={(k) => toggle(place, k)}/>
        </Tile>
        <Tile title={buckets.byWeek ? 'Absents par semaine' : 'Absents par jour'} className="w3">
          <Area unit="soignants absents" empty="Aucun absent sur cette période." color="var(--afternoon)" rows={buckets.list.map(b => ({ key: b.key, title: short(b.key), value: absentOn(b.days) }))}/>
        </Tile>
        <Tile title="Gardes à couvrir" className="w12" note={missing.length > 0 && `${number(missing.length)} au total`}>
          {missing.length === 0 ? <p className="empty">Toutes les gardes de cette sélection sont couvertes.</p> : (
            <div className="table-scroll">
              <table className="report-table">
                <thead><tr><th>Date</th><th>Horaire</th><th>Service</th><th>Unité</th><th>Moment</th><th>Affectés</th><th>Requis</th><th></th></tr></thead>
                <tbody>
                  {missing.slice(0, 60).map(s => (
                    <tr key={s.id}>
                      <td className="first-cap">{long(s.day)}</td><td>{hour(s.start)}</td><td>{s.service}</td><td>{s.unit}</td>
                      <td><i className={`swatch p-${s.period}`}/> {PERIODS[s.period].label}</td>
                      <td>{s.assigned}</td><td>{s.min}</td>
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
  const certs = Object.fromEntries(Object.keys(STATES).map(k => [k, sum(own(report.certifications).filter(c => c.state === k), c => c.count)]));
  const absences = own(report.absences);
  const now = absences.filter(a => a.start <= report.today && a.end >= report.today);
  const headcount = sum(own(report.staff), s => s.count);

  return (
    <>
      <div className="kpis kpis-5">
        <Kpi label="Soignants actifs" value={number(headcount)}/>
        <Kpi label="Absents aujourd'hui" value={number(new Set(now.map(a => a.staff)).size)}/>
        <Kpi label="Absences sur la période" value={number(absences.length)}/>
        <Kpi label="Certifications expirées" value={number(certs.expired)} alert={certs.expired > 0}/>
        <Kpi label="Expirent sous 60 jours" value={number(certs.soon)}/>
      </div>
      <div className="tiles">
        <Tile title="Soignants par service" className="w4">
          <Bars rows={tally(report.staff, 'service')} color="var(--accent)" selected={filters.service} onSelect={(k) => toggle('service', k)}/>
        </Tile>
        <Tile title="Soignants par rôle" note="un soignant peut en avoir plusieurs" className="w4"><Bars rows={tally(own(report.roles), 'role')} color="var(--afternoon)"/></Tile>
        <Tile title="État des certifications" className="w4">
          <Donut unit="certifications" rows={Object.entries(STATES).map(([key, [label, color]]) => ({ key, label, color, value: certs[key] }))}/>
          <Link className="tile-link" to="/certifications?statut=expired">Voir les certifications expirées</Link>
        </Tile>
        <Tile title="Absences par motif" className="w4"><Bars rows={tally(absences, 'type')} color="var(--night)" empty="Aucune absence sur cette période."/></Tile>
        <Tile title="Absences de la période" className="w8" note={`${absences.length} au total`}>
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
      <div className="kpis kpis-4">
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
      <Band title={data.scope === 'service' ? data.services.join(', ') : "Tout l'hôpital"}
        sub={page === 'jour' ? long(data.today) : `Du ${short(data.today)} au ${short(isoDay(addDays(parseDay(data.today), data.days - 1)))}`}
        actions={(
          <div className="band-actions">
            {data.services.length > 1 && (
              <select aria-label="Service" value={filters.service || ''} onChange={e => setFilters(f => ({ ...f, service: e.target.value || null }))}>
                <option value="">Tous les services</option>
                {data.services.map(s => <option key={s}>{s}</option>)}
              </select>
            )}
            {page !== 'jour' && <Slicer label="Période" options={DAYS} value={days} onChange={(d) => { setDays(d); setFilters(f => ({ ...f, bucket: null })); }}/>}
            <Link className="btn btn-band" to="/planning"><Icon name="spark" size={18}/>Remplir</Link>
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
