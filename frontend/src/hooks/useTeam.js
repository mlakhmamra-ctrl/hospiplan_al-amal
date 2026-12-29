import { useState } from 'react';
import { staffApi } from '../api/endpoints';
import { personName, rowsOf } from '../lib/rows';
import { useAuth } from './useAuth';
import { useFetch } from './useFetch';

/** Un cadre qui dirige un service voit d'abord son équipe, et peut élargir à l'hôpital. */
export function useTeam() {
  const { managed } = useAuth();
  const [team, setTeam] = useState(managed.length > 0);
  return { services: managed, team, setTeam, params: team ? { equipe: 1 } : {} };
}

/**
 * Soignants que l'utilisateur peut modifier : tout l'hôpital, ou l'équipe d'un cadre.
 * Retourne la liste pour les formulaires et un test pour les boutons.
 */
export function useEditableStaff() {
  const { isManager, managed } = useAuth();
  const limited = managed.length > 0;
  const { data } = useFetch(() => (isManager
    ? staffApi.list({ is_active: true, ...(limited && { equipe: 1 }) }) : Promise.resolve({ data: [] })), `${isManager}/${limited}`);
  const staff = rowsOf(data).map(s => ({ id: s.id, name: personName(s) }));
  const ids = new Set(staff.map(s => s.id));
  return { staff, canEdit: (id) => isManager && (!limited || ids.has(id)) };
}
