import { useState } from 'react';
import { useAuth } from './useAuth';

/** Un cadre qui dirige un service voit d'abord son équipe, et peut élargir à l'hôpital. */
export function useTeam() {
  const { user } = useAuth();
  const services = user.services || [];
  const [team, setTeam] = useState(services.length > 0);
  return { services, team, setTeam, query: team ? '&equipe=1' : '' };
}
