import { refApi } from '../api/endpoints';
import { useAuth } from '../hooks/useAuth';
import { useFetch } from '../hooks/useFetch';
import ManagerHome from './ManagerHome';
import PersonalHome from './PersonalHome';

function Personal() {
  const { data, error } = useFetch(() => refApi.dashboard());
  if (error) return <div className="alert alert-error" role="alert">Impossible de charger la page : {error}</div>;
  return data ? <PersonalHome data={data}/> : <div className="skeleton" style={{ height: 520 }}/>;
}

export default function Dashboard() {
  const { isManager } = useAuth();
  return isManager ? <ManagerHome/> : <Personal/>;
}
