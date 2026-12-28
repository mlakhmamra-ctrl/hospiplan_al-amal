/** Bouton affiché sous une longue liste tronquée. */
export default function MoreRows({ total, shown, onMore }) {
  if (shown >= total) return null;
  return (
    <div className="more-rows">
      <button className="btn btn-ghost" onClick={onMore}>Afficher plus ({total - shown} restants)</button>
    </div>
  );
}
