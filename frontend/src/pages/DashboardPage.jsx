import { useFetch } from '../hooks/useFetch';
import { refApi } from '../api/hospiplan';

const CRITICALITY = { 1: ['badge-gray','Faible'], 2: ['badge-warn','Moyen'], 3: ['badge-red','Critique'] };

export default function DashboardPage() {
  const { data, loading } = useFetch(() => refApi.dashboard());

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Tableau de bord</h1>
          <p>Vue synthétique de l'hôpital Al Amal</p>
        </div>
      </div>

      {loading ? (
        <div className="loading">Chargement…</div>
      ) : data ? (
        <>
          <div className="kpi-grid">
            <div className="kpi accent">
              <div className="kpi-label">Soignants actifs</div>
              <div className="kpi-value">{data.total_staff_actif}</div>
            </div>
            <div className="kpi danger">
              <div className="kpi-label">Absents aujourd'hui</div>
              <div className="kpi-value">{data.absents_aujourd_hui}</div>
            </div>
            <div className="kpi ok">
              <div className="kpi-label">Gardes cette semaine</div>
              <div className="kpi-value">{data.gardes_cette_semaine}</div>
            </div>
            <div className={`kpi ${data.gardes_non_couvertes_7j > 0 ? 'warning' : 'ok'}`}>
              <div className="kpi-label">Non couvertes / 7j</div>
              <div className="kpi-value">{data.gardes_non_couvertes_7j}</div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <span className="card-title">Services</span>
            </div>
            <table className="tbl">
              <thead>
                <tr><th>Service</th><th>Criticité</th></tr>
              </thead>
              <tbody>
                {data.services.map(s => {
                  const [cls, label] = CRITICALITY[s.criticality_level] || ['badge-gray','—'];
                  return (
                    <tr key={s.id}>
                      <td style={{ fontWeight: 500 }}>{s.name}</td>
                      <td><span className={`badge ${cls}`}>{label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="alert alert-warning">
          <span>Impossible de charger le dashboard — vérifiez que le backend Django tourne sur le port 8000.</span>
        </div>
      )}
    </>
  );
}
