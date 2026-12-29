import MoreRows from './MoreRows';

/** Carte qui montre un chargement, une erreur, un message « vide » ou le tableau. */
export default function ListCard({ loading, error, total, shown, onMore, empty, children }) {
  let content;
  if (loading) content = <div style={{ padding: 24 }}>{[...Array(5)].map((_, i) => <div key={i} className="skeleton" style={{ height: 40, marginBottom: 10 }}/>)}</div>;
  else if (error) content = <div className="alert alert-error" role="alert" style={{ margin: 24 }}>{error}</div>;
  else if (total === 0) content = <p className="empty" style={{ padding: 32, textAlign: 'center' }}>{empty}</p>;
  else content = <>{children}{shown != null && <MoreRows total={total} shown={shown} onMore={onMore}/>}</>;
  return <div className="card" style={{ padding: 0 }}>{content}</div>;
}
