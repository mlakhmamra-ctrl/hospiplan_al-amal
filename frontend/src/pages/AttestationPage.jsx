import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { enrollmentsApi } from '../api/endpoints';

const fmt = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

export default function AttestationPage() {
  const { id } = useParams();
  const [data, setData]   = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    enrollmentsApi.attestation(id).then(r => setData(r.data)).catch(e => setError(e.message));
  }, [id]);

  if (error) return <div className="alert alert-error" role="alert">{error}</div>;
  if (!data) return <div>Chargement…</div>;

  const period = data.start_date === data.end_date
    ? `le ${fmt(data.start_date)}` : `du ${fmt(data.start_date)} au ${fmt(data.end_date)}`;

  return (
    <div>
      <div className="no-print" style={{display:'flex',gap:10,marginBottom:20}}>
        <Link className="btn btn-ghost" to="/formations" style={{textDecoration:'none'}}>← Formations</Link>
        <button className="btn btn-primary" onClick={() => window.print()}>Imprimer / Enregistrer en PDF</button>
      </div>
      <article className="attestation">
        <div>Hôpital Al Amal</div>
        <h1>Attestation de formation</h1>
        <p>Nous attestons que</p>
        <p className="attestation-name">{data.staff_name}</p>
        <p>a suivi la formation</p>
        <p className="attestation-title">{data.training_title}</p>
        <p>{period}{data.location && `, ${data.location}`}.</p>
        {data.trainer && <p>Formateur : {data.trainer}</p>}
        {data.certification_name && <p>Certification associée : {data.certification_name}</p>}
        <footer>
          <div>N° {data.number}<br/>Délivrée le {fmt(data.issued_on)}</div>
          <div>Signature et cachet</div>
        </footer>
      </article>
    </div>
  );
}
