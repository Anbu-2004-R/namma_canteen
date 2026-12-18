import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, ScopeNote } from '../../components';
import { useDocumentTitle } from '../../hooks';
import { useAppState } from '../../state';

export function LoginPage() {
  useDocumentTitle('Sign In');
  const navigate = useNavigate();
  const { admin, loginAsRole, loginDemo, staff, students } = useAppState();

  const [email, setEmail] = useState(students[0]?.email ?? 'ananya.k@campus.edu');
  const [password, setPassword] = useState('demo1234');
  const [error, setError] = useState('');

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError('');
    const result = loginDemo(email, password);
    if (!result.ok || !result.data) {
      setError(result.message);
      return;
    }
    navigate(`/${result.data.role}`);
  };

  const quickEnter = (role: 'student' | 'staff' | 'admin', userId: string) => {
    loginAsRole(role, userId);
    navigate(`/${role}`);
  };

  return (
    <div className="mx-auto w-full max-w-md">
      <p className="text-xs font-medium text-brand">Track B · FR-H15</p>
      <h1 className="mt-1.5 font-display text-2xl font-bold text-ink sm:text-3xl">
        Sign in to Namma Canteen
      </h1>
      <p className="mt-1.5 text-sm text-ink-secondary">
        Use a campus demonstration account to enter your Student, Staff, or Admin workspace.
      </p>

      <ScopeNote track="track-b" className="mt-4">
        Frontend demonstration authentication only. No passwords are sent to an external server.
        Default demo card PIN for seeded students is 1234.
      </ScopeNote>

      <form
        onSubmit={handleSubmit}
        className="mt-5 space-y-4 rounded-xl border border-line bg-surface p-6 shadow-card"
      >
        <div>
          <label htmlFor="login-email" className="block text-xs font-medium text-ink">
            University email
          </label>
          <input
            id="login-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-ink"
          />
        </div>

        <div>
          <label htmlFor="login-password" className="block text-xs font-medium text-ink">
            Password
          </label>
          <input
            id="login-password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-ink"
          />
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        <Button type="submit" size="lg" className="w-full">
          Sign in
        </Button>

        <p className="text-center text-xs text-ink-secondary">
          New student?{' '}
          <Link to="/register" className="font-medium text-action underline-offset-4 hover:underline">
            Create a demo account
          </Link>
        </p>
      </form>

      <section aria-label="Quick demo accounts" className="mt-6">
        <p className="text-xs font-medium text-ink-muted">Quick demo sign-in</p>
        <div className="mt-2.5 divide-y divide-line rounded-xl border border-line bg-surface">
          {students.slice(0, 2).map((stu) => (
            <button
              key={stu.id}
              type="button"
              onClick={() => quickEnter('student', stu.id)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-canvas cursor-pointer"
            >
              <div>
                <p className="font-medium text-ink">{stu.name}</p>
                <p className="text-xs text-ink-muted">Student · {stu.email}</p>
              </div>
              <span className="text-xs font-medium text-action">Enter</span>
            </button>
          ))}
          {staff[0] && (
            <button
              type="button"
              onClick={() => quickEnter('staff', staff[0].id)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-canvas cursor-pointer"
            >
              <div>
                <p className="font-medium text-ink">{staff[0].name}</p>
                <p className="text-xs text-ink-muted">Staff · {staff[0].email}</p>
              </div>
              <span className="text-xs font-medium text-action">Enter</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => quickEnter('admin', admin.id)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-canvas cursor-pointer"
          >
            <div>
              <p className="font-medium text-ink">{admin.name}</p>
              <p className="text-xs text-ink-muted">Admin · {admin.email}</p>
            </div>
            <span className="text-xs font-medium text-action">Enter</span>
          </button>
        </div>
      </section>
    </div>
  );
}
