import { useFetch } from '../hooks/useFetch';
import { refApi } from '../api/endpoints';

const KPI = ({ label, value, sub, color }) => (
  <div style={{background:'#fff',borderRadius:12,border:'1px solid rgba(0,0,0,.07)',
    padding:'20px 24px',borderLeft:`4px solid ${color}`}}>
    <div style={{fontSize:12,fontWeight:600,color:'#8a96a8',textTransform:'uppercase',
      letterSpacing:'.6px',marginBottom:8}}>{label}</div>
    <div style={{fontSize:30,fontWeight:700,color:'#1a2535',lineHeight:1}}>{value ?? '—'}</div>
    {sub && <div style={{fontSize:12,color:'#8a96a8',marginTop:6}}>{sub}</div>}
  </div>
);

const CRIT_LABEL = {1:'Normal',2:'Élevé',3:'Critique'};
const CRIT_COLOR = {1:'#1aaf85',2:'#e89c0f',3:'#e24b4a'};

export default function Dashboard() {
  const { data, loading, error } = useFetch(() => refApi.dashboard());

  return (
    <div>
      <div className="page-header">
        <div className="page-title">Tableau de bord</div>
        <div className="page-sub">Vue d'ensemble — Hôpital Al Amal</div>
      </div>

      {loading ? (
        <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:16}}>
          {[...Array(4)].map((_,i)=>(
            <div key={i} className="skeleton" style={{height:100}}/>
          ))}
        </div>
      ) : error ? (
        <div className="alert alert-error">
          <strong>Impossible de charger le tableau de bord.</strong><br/>
          {error}. Vérifiez que le serveur backend est bien lancé sur le port 8001.
        </div>
      ) : (
        <>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:16,marginBottom:28}}>
            <KPI label="Soignants actifs"      value={data?.total_staff_actif}         color="#1aaf85" sub="personnel actif" />
            <KPI label="Absents aujourd'hui"   value={data?.absents_aujourd_hui}       color="#e24b4a" sub="absences en cours" />
            <KPI label="Gardes cette semaine"  value={data?.gardes_cette_semaine}      color="#3489dd" sub="7 prochains jours" />
            <KPI label="Gardes non couvertes"  value={data?.gardes_non_couvertes_7j}   color="#e89c0f" sub="sous le minimum" />
          </div>

          <div className="card">
            <div style={{fontSize:14,fontWeight:600,marginBottom:16,color:'#1a2535'}}>Services</div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(160px,1fr))',gap:10}}>
              {data?.services?.map(s => (
                <div key={s.id} style={{padding:'14px 16px',borderRadius:8,
                  border:`1px solid ${CRIT_COLOR[s.criticality_level]}30`,
                  background:`${CRIT_COLOR[s.criticality_level]}08`}}>
                  <div style={{fontSize:13,fontWeight:600,color:'#1a2535',marginBottom:4}}>{s.name}</div>
                  <div style={{fontSize:11,color:CRIT_COLOR[s.criticality_level],fontWeight:600}}>
                    Criticité {CRIT_LABEL[s.criticality_level]}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
