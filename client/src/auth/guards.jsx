import { Navigate } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import { Loading } from '../components/ui.jsx';

/** UI-only convenience. The server re-checks permissions on every request. */
export function RequireAuth({ children, any, role }) {
  const { user, ready, can } = useAuth();
  if (!ready) return <Loading />;
  if (!user) return <Navigate to="/" replace />; // never reveal the private sign-in address
  if (role && user.role !== role) return <Navigate to={user.role === 'rider' ? '/rider' : '/admin'} replace />;
  if (!role && user.role === 'rider') return <Navigate to="/rider" replace />;
  if (any && !can(...any)) return <Navigate to="/admin" replace />;
  return children;
}
