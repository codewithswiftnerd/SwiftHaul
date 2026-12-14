import { useState } from 'react';
import { Navigate, useLocation, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import { Field, Alert } from '../../components/ui.jsx';

export default function Login() {
  const { user, login, ready } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (ready && user) return <Navigate to={user.role === 'rider' ? '/rider' : '/admin'} replace />;
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { const u = await login(email, password); nav(u.role === 'rider' ? '/rider' : (loc.state?.from || '/admin'), { replace: true }); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="login-wrap">
      <form className="card narrow" onSubmit={submit} style={{ width: '100%' }}>
        <h1 style={{ fontSize: 30 }}>Staff sign in</h1>
        <Alert>{err}</Alert>
        <Field label="Email"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" /></Field>
        <Field label="Password"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></Field>
        <button className="btn" style={{ width: '100%' }} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="muted center" style={{ marginTop: 16 }}><Link to="/">Back to website</Link></p>
      </form>
    </div>
  );
}
