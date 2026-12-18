import { useEffect, useState, type FormEvent } from 'react';
import { MIN_PASSWORD_LENGTH } from '@kazuguru/shared';
import { AlertIcon, EyeIcon, EyeOffIcon } from '../components/Icons.tsx';
import { AccountExistsError, api, ServerAwayError, WrongLoginError } from '../sync/api.ts';
import { sync, type SessionState } from '../sync/engine.ts';
import { IS_APP, normalizeServerAddress, serverAddress, setServerAddress } from '../lib/client.ts';

type LoginError = 'wrong' | 'away' | 'empty' | 'short' | 'mismatch' | 'exists' | 'server';

const MESSAGES: Record<LoginError, string> = {
  wrong: 'Wrong login or password',
  away: 'The server cannot be reached. Try again when you are online.',
  empty: 'Enter your login and password.',
  short: `Use at least ${MIN_PASSWORD_LENGTH} characters for the password.`,
  mismatch: 'The two passwords are not the same.',
  exists: 'The account already exists. Log in with it.',
  server: 'Enter the address of your KAzuGuru server, for example https://laptop.your-tailnet.ts.net.',
};

/**
 * G1: login name and password on one screen. While no account exists, the same screen creates
 * it, once. After a new password (G3) the screen appears again; waiting changes are kept.
 */
export function Login({ session }: { session: SessionState }) {
  const [mode, setMode] = useState<'login' | 'create'>('login');
  const [login, setLogin] = useState(session.login ?? '');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<LoginError | null>(null);
  const [busy, setBusy] = useState(false);
  // The store app asks which server to use (milestone 8); in the browser, it is where the app came from.
  const [server, setServer] = useState(serverAddress() ?? '');
  const [checkedServer, setCheckedServer] = useState(serverAddress());
  const creating = mode === 'create';

  useEffect(() => {
    document.title = 'Log in · KAzuGuru';
    if (session.state !== 'none') return;
    if (IS_APP && !checkedServer) return;
    let active = true;
    api
      .setupState()
      .then(({ accountExists }) => {
        if (active && !accountExists) setMode('create');
      })
      .catch(() => {
        // Offline: logging in shows the error when it is tried.
      });
    return () => {
      active = false;
    };
  }, [session.state, checkedServer]);

  /** The app: keep the address as entered, and see whether its account still has to be created. */
  function applyServer(): boolean {
    const address = normalizeServerAddress(server);
    if (!address) return false;
    setServer(address);
    setServerAddress(address);
    if (address !== checkedServer) setCheckedServer(address);
    return true;
  }

  function fail(kind: LoginError, field: 'login' | 'password' | 'repeat' | 'server' = 'password') {
    setError(kind);
    document.getElementById(field)?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (IS_APP && !applyServer()) return fail('server', 'server');
    if (!login.trim()) return fail('empty', 'login');
    if (!password) return fail('empty');
    if (creating && password.length < MIN_PASSWORD_LENGTH) return fail('short');
    if (creating && password !== repeat) return fail('mismatch', 'repeat');

    setBusy(true);
    setError(null);
    try {
      if (creating) await sync.createAccount(login.trim(), password);
      else await sync.login(login.trim(), password);
    } catch (e) {
      setBusy(false);
      if (e instanceof WrongLoginError) {
        setPassword('');
        fail('wrong');
      } else if (e instanceof AccountExistsError) {
        setMode('login');
        setPassword('');
        setRepeat('');
        fail('exists');
      } else if (e instanceof ServerAwayError) setError('away');
      else throw e;
    }
  }

  const passwordInvalid = error === 'wrong' || error === 'short';

  return (
    <main className="login-screen">
      <header className="login-paper">
        <h1 className="login-title">KAzuGuru</h1>
      </header>
      {creating && (
        <div>
          <h2 className="sync-heading">Create your account</h2>
          <p className="login-note">
            KAzuGuru has one account. You can create it here once; after that, this screen only logs in.
          </p>
        </div>
      )}
      {session.state === 'expired' && (
        <p className="login-note" role="status">
          Log in again. The changes on this device are kept and sent after logging in.
        </p>
      )}
      <form className="login-form" onSubmit={submit} noValidate>
        {IS_APP && (
          <div className="field">
            <label htmlFor="server" className="field-label">
              Server
            </label>
            <input
              id="server"
              className="input"
              type="url"
              inputMode="url"
              autoComplete="url"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="https://laptop.your-tailnet.ts.net"
              value={server}
              aria-invalid={error === 'server' ? true : undefined}
              aria-describedby="server-hint"
              onChange={(e) => setServer(e.target.value)}
              onBlur={() => server.trim() && applyServer()}
            />
            <div id="server-hint" className="hint">
              The address of your KAzuGuru server in Tailscale. Tailscale must be on to log in.
            </div>
            {error === 'server' && <ErrorLine kind="server" />}
          </div>
        )}
        <div className="field">
          <label htmlFor="login" className="field-label">
            Login
          </label>
          <input
            id="login"
            className="input"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={login}
            onChange={(e) => setLogin(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="password" className="field-label">
            Password
          </label>
          <div className="password-wrap">
            <input
              id="password"
              className="input"
              type={show ? 'text' : 'password'}
              autoComplete={creating ? 'new-password' : 'current-password'}
              value={password}
              aria-invalid={passwordInvalid ? true : undefined}
              aria-describedby={[creating ? 'password-hint' : '', error && !creating ? 'login-error' : ''].join(' ').trim() || undefined}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="password-toggle"
              aria-label={show ? 'Hide password' : 'Show password'}
              onClick={() => setShow(!show)}
            >
              {show ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
          {creating && (
            <div id="password-hint" className="hint">
              At least {MIN_PASSWORD_LENGTH} characters
            </div>
          )}
          {error && error !== 'server' && !creating && <ErrorLine kind={error} />}
        </div>
        {creating && (
          <div className="field">
            <label htmlFor="repeat" className="field-label">
              Repeat the password
            </label>
            <input
              id="repeat"
              className="input"
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              value={repeat}
              aria-invalid={error === 'mismatch' ? true : undefined}
              aria-describedby={error ? 'login-error' : undefined}
              onChange={(e) => setRepeat(e.target.value)}
            />
            {error && error !== 'server' && <ErrorLine kind={error} />}
          </div>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {creating ? (busy ? 'Creating…' : 'Create account') : busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      {error === 'wrong' && <p className="login-note">Forgotten? Set a new password on your mini PC.</p>}
    </main>
  );
}

function ErrorLine({ kind }: { kind: LoginError }) {
  return (
    <div id="login-error" className="error" role="alert">
      <AlertIcon />
      {MESSAGES[kind]}
    </div>
  );
}
