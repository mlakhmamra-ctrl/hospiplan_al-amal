export default function TeamToggle({ services, team, setTeam }) {
  if (services.length === 0) return null;
  return (
    <div className="segmented team-toggle" role="group" aria-label="Périmètre">
      <button aria-pressed={team} onClick={() => setTeam(true)}>{services.join(', ')}</button>
      <button aria-pressed={!team} onClick={() => setTeam(false)}>Tout l'hôpital</button>
    </div>
  );
}
