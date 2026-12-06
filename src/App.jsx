import { useAuthState, useLogout, useRole } from './backend';
import Login from './Login.jsx';
import Dashboard from './Dashboard.jsx';
import Admin from './Admin.jsx';

export default function App() {
  const { loading, signedIn } = useAuthState();
  const role = useRole(signedIn);
  const logout = useLogout();

  if (loading) return <div className="center">Loading…</div>;
  if (!signedIn) return <Login />;
  if (!role) return <div className="center">Loading…</div>;
  if (role === 'admin') return <Admin onLogout={logout} />;
  if (role === 'team') return <Dashboard onLogout={logout} />;
  return (
    <div className="center">
      <p>This account is not set up for Tradewars.</p>
      <button onClick={logout}>Log out</button>
    </div>
  );
}
