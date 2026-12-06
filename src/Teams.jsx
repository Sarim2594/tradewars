import { useState } from 'react';
import { rpc, useTeams } from './backend';
import { PasswordInput } from './ui';

const MIN = 8;

// Asks for a password twice. Returns a problem text, or '' when both match and are long enough.
const check = (pw, again) =>
  pw.length < MIN ? `The password must be at least ${MIN} characters long.`
  : pw !== pw.trim() ? 'The password cannot start or end with a space.'
  : pw !== again ? 'The two passwords do not match.' : '';

// Admin: add teams (name + password you type), reset a team's password, remove a team.
// Passwords are stored scrambled (hashed), so they can never be read back, only replaced.
export default function Teams({ onMsg, onAsk }) {
  const teams = useTeams(); // live list (names only)
  const [dialog, setDialog] = useState(null); // { kind: 'add' } or { kind: 'reset', team }
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  function open(d) { setDialog(d); setName(''); setPw(''); setAgain(''); setError(''); setDone(''); }
  const close = () => setDialog(null);

  async function submit(e) {
    e.preventDefault();
    const add = dialog.kind === 'add';
    if (add && !name.trim()) { setError('Enter the team name.'); return; }
    const problem = check(pw, again);
    if (problem) { setError(problem); return; }
    setBusy(true); setError(''); setDone('');
    const { data, error: err } = add
      ? await rpc('admin_create_team', { name: name.trim(), password: pw })
      : await rpc('admin_reset_team_password', { id: dialog.team.id, password: pw });
    setBusy(false);
    if (err) { setError(err.message); return; }
    if (add) {
      // Stay open for the next team: clear the fields and say what was created.
      setDone(`${data.name} was created.`); setName(''); setPw(''); setAgain('');
    } else {
      onMsg({ type: 'ok', text: `New password set for ${data.name}. They were logged out everywhere.` });
      close();
    }
  }

  function remove(t) {
    onAsk({ title: `Remove ${t.name}?`, cta: 'Remove team', danger: true,
      body: 'This deletes the team, its login, its shares, trades and round history. It cannot be undone.',
      action: async () => {
        const { error: err } = await rpc('admin_remove_team', { id: t.id });
        onMsg(err ? { type: 'err', text: err.message } : { type: 'ok', text: `${t.name} removed.` });
      } });
  }

  return (
    <section className="card">
      <h2 className="h">Teams and logins <span className="muted small">{teams.length} {teams.length === 1 ? 'team' : 'teams'}</span></h2>
      <p className="muted small">Each team starts with the starting cash and logs in with its team name (capitals and spaces do not matter).
        Passwords are stored scrambled and cannot be viewed later: if a team forgets, set a new one with Reset password.</p>
      <div className="row">
        <button className="btn gold grow" onClick={() => open({ kind: 'add' })}>Add team</button>
      </div>

      {teams.length > 0 && (
        <div className="scroll">
          <table>
            <thead><tr><th>Team</th><th /></tr></thead>
            <tbody>
              {teams.map((t) => (
                <tr key={t.id}>
                  <td>{t.name}</td>
                  <td className="num">
                    <button className="btn ghost sm" onClick={() => open({ kind: 'reset', team: t })}>Reset password</button>{' '}
                    <button className="btn ghost sm" onClick={() => remove(t)}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {dialog && (
        <div className="overlay" onClick={close}>
          <form className="card dialog" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
            <h2 className="h">{dialog.kind === 'add' ? 'Add a team' : `New password for ${dialog.team.name}`}</h2>
            {dialog.kind === 'reset' && <p className="muted small">The team is logged out on every device and must use the new password.</p>}
            {dialog.kind === 'add' && (
              <label>Team name
                <input value={name} onChange={(e) => setName(e.target.value)} autoFocus autoComplete="off" />
              </label>
            )}
            <label>Password (at least {MIN} characters)
              <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} autoFocus={dialog.kind === 'reset'} autoComplete="new-password" />
            </label>
            <label>Retype password
              <PasswordInput value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
            </label>
            {error && <div className="toast err">{error}</div>}
            {done && <div className="toast ok">{done} You can add another.</div>}
            <div className="row">
              <button type="button" className="btn ghost" onClick={close}>{done ? 'Done' : 'Cancel'}</button>
              <button className="btn gold grow" disabled={busy || !pw || !again || (dialog.kind === 'add' && !name.trim())}>
                {busy ? 'Saving…' : dialog.kind === 'add' ? 'Create team' : 'Set new password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
