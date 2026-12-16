import { useEffect, useState, type FormEvent } from 'react';
import { AlertIcon, EyeIcon, EyeOffIcon } from '../components/Icons.tsx';
import { ServerAwayError, WrongLoginError } from '../sync/api.ts';
import { sync, type SessionState } from '../sync/engine.ts';

/**
 * G1: login name and password on one screen. There is no sign-up: the account is made on the
 * mini PC. After a new password (G3) the same screen appears; waiting changes are kept.
 */
export function Login({ session }: { session: SessionState }) {
  const [login, setLogin] = useState(session.login ?? '');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<'wrong' | 'away' | 'empty' | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = 'Log in · KAzuGuru';
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!login.trim() || !password) {
      setError('empty');
      document.getElementById(login.trim() ? 'password' : 'login')?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await sync.login(login.trim(), password);
    } catch (e) {
      setBusy(false);
      if (e instanceof WrongLoginError) {
        setError('wrong');
        setPassword('');
        document.getElementById('password')?.focus();
      } else if (e instanceof ServerAwayError) setError('away');
      else throw e;
    }
  }

  return (
    <main className="login-screen">
      <header className="login-paper">
        <h1 className="login-title">KAzuGuru</h1>
      </header>
      {session.state === 'expired' && (
        <p className="login-note" role="status">
          Log in again. The changes on this device are kept and sent after logging in.
        </p>
      )}
      <form className="login-form" onSubmit={submit} noValidate>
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
              autoComplete="current-password"
              value={password}
              aria-invalid={error === 'wrong' ? true : undefined}
              aria-describedby={error ? 'login-error' : undefined}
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
          {error && (
            <div id="login-error" className="error" role="alert">
              <AlertIcon />
              {error === 'wrong'
                ? 'Wrong login or password'
                : error === 'empty'
                  ? 'Enter your login and password.'
                  : 'The server cannot be reached. Try again when you are online.'}
            </div>
          )}
        </div>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      {error === 'wrong' && <p className="login-note">Forgotten? Set a new password on your mini PC.</p>}
    </main>
  );
}
