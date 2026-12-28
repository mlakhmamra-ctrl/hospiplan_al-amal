import { refApi } from '../api/endpoints';
import { useAuth } from '../hooks/useAuth';
import { useFetch } from '../hooks/useFetch';
import ManagerReport from './ManagerReport';
import PersonalReport from './PersonalReport';

function Personal() {
  const { data, error } = useFetch(() => refApi.dashboard());
  if (error) return <div className="alert alert-error" role="alert">Impossible de charger le tableau de bord : {error}</div>;
  return data ? <PersonalReport data={data}/> : <div className="skeleton" style={{ height: 520 }}/>;
}

export default function Dashboard() {
  const { isManager } = useAuth();
  return isManager ? <ManagerReport/> : <Personal/>;
}
