import { useState } from 'react';
import { useLogin } from './backend';
import { Logo, PasswordInput } from './ui';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const login = useLogin();

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    const problem = await login(username, password);
    setBusy(false);
    if (problem) setError(problem);
  }

  return (
    <div className="center">
      <div className="hero-logo">
        <Logo size={56} />
        <h1 className="logo">TRADE<span>WARS</span></h1>
        <p className="tag-line">Flare virtual investing competition</p>
      </div>
      <form className="card login" onSubmit={submit}>
        <label>Name
          <input value={username} onChange={(e) => setUsername(e.target.value)}
                 autoCapitalize="none" autoCorrect="off" autoFocus />
        </label>
        <label>Password
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </label>
        {import.meta.env.VITE_DEMO && (
          <div className="toast ok">Preview mode: type any team name, or <b>admin</b>, with any password.</div>
        )}
        {error && <div className="toast err">{error}</div>}
        <button className="btn gold" disabled={busy || !username || !password}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </div>
  );
}
