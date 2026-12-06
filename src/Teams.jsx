import { useState } from 'react';
import { rpc, useTeams } from './backend';

// Admin: create team logins, see their passwords, download them, remove a team.
export default function Teams({ onMsg, onAsk }) {
  const teams = useTeams(); // live list
  const [names, setNames] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);

  async function create() {
    const list = names.split('\n').map((s) => s.trim()).filter(Boolean);
    if (list.length === 0) return;
    setBusy(true);
    const { data, error } = await rpc('admin_create_teams', { names: list });
    setBusy(false);
    if (error) { onMsg({ type: 'err', text: error.message }); return; }
    const made = data.filter((r) => r.ok);
    const skipped = data.filter((r) => !r.ok);
    setNames(skipped.map((r) => r.name).join('\n')); // leave only the ones that failed, to fix and retry
    onMsg({
      type: skipped.length ? 'err' : 'ok',
      text: `Created ${made.length} team${made.length === 1 ? '' : 's'}.` +
        (skipped.length ? ` Skipped: ${skipped.map((r) => `${r.name} (${r.error})`).join(', ')}` : ''),
    });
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
    const lines = [['Team (type this to log in)', 'Password'], ...teams.map((t) => [t.name, t.password ?? ''])];
    const csv = lines.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'tradewars-logins.csv'; a.click();
  }

  return (
    <section className="card">
      <h2 className="h">Teams and logins <span className="muted small">{teams.length} {teams.length === 1 ? 'team' : 'teams'}</span></h2>
      <p className="muted small">Type one team name per line and press Create. Each team gets its own password and starts with the starting cash.
        Teams log in with their team name; capitals and spaces do not matter.</p>
      <textarea rows="4" value={names} onChange={(e) => setNames(e.target.value)} placeholder={'Alpha Wolves\nBull Runners\nBear Squad'} />
      <div className="row">
        <button className="btn gold grow" disabled={busy || !names.trim()} onClick={create}>{busy ? 'Creating…' : 'Create teams'}</button>
      </div>
      {teams.length > 0 && <>
        <div className="row">
          <button className="btn ghost sm" onClick={() => setShow((s) => !s)}>{show ? 'Hide passwords' : 'Show passwords'}</button>
          <button className="btn ghost sm" onClick={download}>Download logins (CSV)</button>
        </div>
        <div className="scroll">
          <table>
            <thead><tr><th>Team</th><th>Password</th><th /></tr></thead>
            <tbody>
              {teams.map((t) => (
                <tr key={t.id}>
                  <td>{t.name}</td>
                  <td className="num">{t.password == null ? '–' : show ? <code>{t.password}</code> : '••••••••••'}</td>
                  <td><button className="btn ghost sm" onClick={() => remove(t)}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
    </section>
  );
}
