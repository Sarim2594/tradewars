import { useState } from 'react';
import { rpc, useTeams } from './backend';

// "Team name, password" per line. The password is optional: without one, a random one is made.
// The text before the FIRST comma is the name, everything after it is the password.
function parseLines(text) {
  return text.split('\n').map((line) => {
    const i = line.indexOf(',');
    const name = (i < 0 ? line : line.slice(0, i)).trim();
    const password = i < 0 ? '' : line.slice(i + 1).trim();
    return { name, password };
  }).filter((t) => t.name);
}

// Admin: create team logins, set or reset passwords, remove a team.
// Passwords are stored hashed, so they can never be shown again. The ones just set are
// listed once in the "save these now" box.
export default function Teams({ onMsg, onAsk }) {
  const teams = useTeams(); // live list (names only)
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState([]); // [{ name, password }] shown once
  const [reset, setReset] = useState(null); // team being reset
  const [newPw, setNewPw] = useState('');

  async function create() {
    const list = parseLines(text);
    if (list.length === 0) return;
    setBusy(true);
    const { data, error } = await rpc('admin_create_teams', { teams: list.map((t) => ({ name: t.name, password: t.password || undefined })) });
    setBusy(false);
    if (error) { onMsg({ type: 'err', text: error.message }); return; }
    const made = data.filter((r) => r.ok);
    const skipped = data.filter((r) => !r.ok);
    setIssued((old) => [...old, ...made.map((r) => ({ name: r.name, password: r.password }))]);
    // Leave only the lines that failed, so they can be fixed and tried again.
    const failed = new Set(skipped.map((r) => r.name));
    setText(list.filter((t) => failed.has(t.name)).map((t) => (t.password ? `${t.name}, ${t.password}` : t.name)).join('\n'));
    onMsg({
      type: skipped.length ? 'err' : 'ok',
      text: `Created ${made.length} team${made.length === 1 ? '' : 's'}.` +
        (skipped.length ? ` Skipped: ${skipped.map((r) => `${r.name} (${r.error})`).join(', ')}` : ''),
    });
  }

  async function doReset() {
    const { data, error } = await rpc('admin_reset_team_password', { id: reset.id, password: newPw.trim() || undefined });
    if (error) { onMsg({ type: 'err', text: error.message }); return; }
    setIssued((old) => [...old.filter((x) => x.name !== data.name), { name: data.name, password: data.password }]);
    onMsg({ type: 'ok', text: `New password set for ${data.name}. They were logged out everywhere.` });
    setReset(null); setNewPw('');
  }

  function remove(t) {
    onAsk({ title: `Remove ${t.name}?`, cta: 'Remove team', danger: true,
      body: 'This deletes the team, its login, its shares, trades and round history. It cannot be undone.',
      action: async () => {
        const { error } = await rpc('admin_remove_team', { id: t.id });
        onMsg(error ? { type: 'err', text: error.message } : { type: 'ok', text: `${t.name} removed.` });
      } });
  }

  function download() {
    const lines = [['Team (type this to log in)', 'Password'], ...issued.map((t) => [t.name, t.password])];
    const csv = lines.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'tradewars-logins.csv'; a.click();
  }

  return (
    <section className="card">
      <h2 className="h">Teams and logins <span className="muted small">{teams.length} {teams.length === 1 ? 'team' : 'teams'}</span></h2>
      <p className="muted small">One team per line, as <b>Team name, password</b> (at least 8 characters). Leave the password off and one is made for you.
        Each team starts with the starting cash. Teams log in with their team name; capitals and spaces do not matter.</p>
      <textarea rows="4" value={text} onChange={(e) => setText(e.target.value)} placeholder={'Alpha Wolves, mypassword123\nBull Runners\nBear Squad, another-pass-9'} />
      <div className="row">
        <button className="btn gold grow" disabled={busy || !text.trim()} onClick={create}>{busy ? 'Creating…' : 'Create teams'}</button>
      </div>

      {issued.length > 0 && (
        <div className="toast ok">
          <b>Save these passwords now.</b> They are stored scrambled and can never be shown again (leaving this page clears this list).
          <div className="scroll">
            <table>
              <thead><tr><th>Team</th><th>Password</th></tr></thead>
              <tbody>{issued.map((t) => <tr key={t.name}><td>{t.name}</td><td><code>{t.password}</code></td></tr>)}</tbody>
            </table>
          </div>
          <div className="row">
            <button className="btn gold sm" onClick={download}>Download (CSV)</button>
            <button className="btn ghost sm" onClick={() => setIssued([])}>I saved them, hide</button>
          </div>
        </div>
      )}

      {teams.length > 0 && (
        <div className="scroll">
          <table>
            <thead><tr><th>Team</th><th /></tr></thead>
            <tbody>
              {teams.map((t) => (
                <tr key={t.id}>
                  <td>{t.name}</td>
                  <td className="num">
                    <button className="btn ghost sm" onClick={() => { setReset(t); setNewPw(''); }}>Reset password</button>{' '}
                    <button className="btn ghost sm" onClick={() => remove(t)}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {reset && (
        <div className="overlay" onClick={() => setReset(null)}>
          <div className="card dialog" onClick={(e) => e.stopPropagation()}>
            <h2 className="h">Reset password for {reset.name}</h2>
            <p className="muted">Type the new password, or leave it empty to make a random one. The team is logged out on every device and must use the new password.</p>
            <label>New password (at least 8 characters)
              <input value={newPw} onChange={(e) => setNewPw(e.target.value)} autoFocus placeholder="Leave empty for a random password"
                     autoComplete="off" onKeyDown={(e) => e.key === 'Enter' && doReset()} />
            </label>
            <div className="row">
              <button className="btn ghost" onClick={() => setReset(null)}>Cancel</button>
              <button className="btn gold grow" onClick={doReset}>Set new password</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
