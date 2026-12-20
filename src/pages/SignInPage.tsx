import React, { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { TopBar } from '../components/shell/TopBar';
import { Avatar } from '../components/community/People';
import { Button } from '../components/ui/Button';
import { TextField } from '../components/ui/Field';
import { Reveal } from '../components/ui/Motion';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { useToast } from '../components/ui/Toast';
import { cn } from '../components/ui/cn';
import { colorName } from '../components/ui/colorNames';
import { actions, getBackend, importLocalDesigns, markImportOffered, shouldOfferImport, useUsernameProblem, useUsers, LIMITS, PAPER_COLORS, StoreError, type User } from '../store';
import type { useToast as UseToast } from '../components/ui/Toast';
import { ROUTES, queryParam, navigate, usePageTitle } from '../router';

/** Where to go after signing in: the page that sent you here, or Explore. */
function next(): string {
  const n = queryParam('next');
  // only a path on this site (not "//other.site"), and not the sign-in page itself
  return n && n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/signin') ? n : ROUTES.explore;
}

/**
 * On the real site, after signing in: offer once to copy the designs made in this browser before
 * accounts existed into this account, as drafts.
 */
function offerLocalImport(user: User, toast: ReturnType<typeof UseToast>) {
  if (getBackend().kind !== 'supabase') return;
  const list = shouldOfferImport(user.id);
  if (!list.length) return;
  markImportOffered(user.id);
  toast.show({
    title: `Bring your ${list.length === 1 ? 'design' : `${list.length} designs`} from this browser?`,
    detail: 'Made here before accounts existed. They’re copied into your account as drafts.',
    action: {
      label: 'Bring them',
      onClick: () =>
        void importLocalDesigns(list).then(
          (n) => toast.show({ title: `${n} ${n === 1 ? 'design' : 'designs'} added to your drafts` }),
          (e) => toast.show({ tone: 'error', title: 'Couldn’t copy them all', detail: (e as Error).message }),
        ),
    },
  });
}

const suggest = (name: string) =>
  name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, LIMITS.handleLength);

/** Name, username, colour (and a password on the real site): makes an account and signs in. */
const CreateAccount: React.FC<{ passwords: boolean; colorSeed: number }> = ({ passwords, colorSeed }) => {
  const toast = useToast();
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [handleTouched, setHandleTouched] = useState(false);
  const [password, setPassword] = useState('');
  const [color, setColor] = useState(PAPER_COLORS[colorSeed % PAPER_COLORS.length]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const handleValue = handleTouched ? handle : suggest(name);
  // checked as you type (once there's something to check), by the same rules as saving
  const problem = useUsernameProblem(handleValue, handleValue.length >= 2 || handleTouched).data ?? null;
  const passwordProblem = passwords && password.length > 0 && password.length < 8 ? 'Use at least 8 characters.' : null;
  const ready = !!name.trim() && !problem && (!passwords || password.length >= 8);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    try {
      const u = await actions.signUp({ name, handle: handleValue, color, password: passwords ? password : undefined });
      toast.show({ title: `Welcome, ${u.name}` });
      offerLocalImport(u, toast);
      navigate(next(), { replace: true });
    } catch (err) {
      setError(err instanceof StoreError ? err.message : `Couldn’t make the account: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void create(e)} className="space-y-5 rounded-lg border border-line bg-surface-raised p-6">
      <TextField label="Name" value={name} maxCount={LIMITS.nameLength} onChange={(e) => { setName(e.target.value); setError(null); }} autoComplete="name" placeholder="Your name" />
      <TextField
        label="Username"
        prefix="@"
        value={handleValue}
        maxCount={LIMITS.handleLength}
        onChange={(e) => { setHandleTouched(true); setHandle(e.target.value.toLowerCase()); setError(null); }}
        hint={passwords ? 'You sign in with it, and it’s in your profile link. Lowercase letters, numbers, dots and dashes.' : 'Lowercase letters, numbers, dots and dashes. It’s in your profile link.'}
        error={name.trim() || handleTouched ? problem : null}
        autoComplete="username"
      />
      {passwords && (
        <TextField
          label="Password"
          type="password"
          value={password}
          onChange={(e) => { setPassword(e.target.value); setError(null); }}
          autoComplete="new-password"
          hint="At least 8 characters. There’s no email on your account, so keep it safe: a forgotten password can only be reset by the site’s admin."
          error={passwordProblem}
        />
      )}
      <fieldset>
        <legend className="text-sm font-medium text-ink">Your paper colour</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {PAPER_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={colorName(c)}
              title={colorName(c)}
              aria-pressed={c === color}
              onClick={() => setColor(c)}
              className={cn(
                'grid size-8 place-items-center rounded-sm transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2',
                c === color ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface-raised' : 'hover:-translate-y-0.5',
              )}
              style={{ backgroundColor: c }}
            >
              {c === color && <Check className="size-4 text-band-ink" strokeWidth={2.5} />}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="flex items-center gap-3 border-t border-line pt-5">
        <Avatar user={{ name: name || '?', color }} size="md" />
        <div className="min-w-0 flex-1 text-sm">
          <div className="truncate font-medium text-ink">{name || 'Your name'}</div>
          <div className="truncate text-ink-muted">@{handleValue || 'username'}</div>
        </div>
        <Button type="submit" variant="primary" disabled={!ready || busy}>
          {busy ? 'Making it…' : passwords ? 'Create account' : 'Create profile'}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
    </form>
  );
};

/** Username and password (the real site). */
const SignIn: React.FC = () => {
  const toast = useToast();
  const [handle, setHandle] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const u = await actions.signIn(handle.trim().replace(/^@/, ''), password);
      offerLocalImport(u, toast);
      navigate(next(), { replace: true });
    } catch (err) {
      setError(err instanceof StoreError ? err.message : `Couldn’t sign in: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-5 rounded-lg border border-line bg-surface-raised p-6">
      <TextField label="Username" prefix="@" value={handle} onChange={(e) => { setHandle(e.target.value.toLowerCase()); setError(null); }} autoComplete="username" autoCapitalize="none" spellCheck={false} />
      <TextField label="Password" type="password" value={password} onChange={(e) => { setPassword(e.target.value); setError(null); }} autoComplete="current-password" />
      <div className="flex items-center justify-between gap-3 border-t border-line pt-5">
        <p className="text-xs text-ink-muted">Forgot your password? Ask the site’s admin to reset it.</p>
        <Button type="submit" variant="primary" disabled={!handle.trim() || !password || busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
    </form>
  );
};

export const SignInPage: React.FC = () => {
  usePageTitle('Sign in');
  const backend = getBackend();
  const [mode, setMode] = useState<'signin' | 'create'>(queryParam('new') ? 'create' : 'signin');

  if (backend.passwords) {
    return (
      <div className="min-h-dvh bg-canvas">
        <TopBar route="signin" className="sticky top-0 z-40" />
        <main className="mx-auto grid max-w-md grid-cols-[minmax(0,1fr)] px-6 py-16">
          <Reveal>
            <h1 className="font-display text-4xl font-semibold tracking-tight text-ink">{mode === 'signin' ? 'Sign in' : 'Make an account'}</h1>
            <p className="mt-3 text-ink-muted">Share your designs, like and comment on others, and remix them. Just a username and a password, no email.</p>
            <SegmentedControl<'signin' | 'create'>
              label="Sign in or make an account"
              className="mt-8 w-full"
              value={mode}
              onChange={setMode}
              segments={[
                { value: 'signin', label: 'Sign in' },
                { value: 'create', label: 'New account' },
              ]}
            />
            <div className="mt-5">{mode === 'signin' ? <SignIn /> : <CreateAccount passwords colorSeed={0} />}</div>
          </Reveal>
        </main>
      </div>
    );
  }
  return <LocalSignIn />;
};

/** This browser only: make a profile, or continue as any profile here (no passwords). */
const LocalSignIn: React.FC = () => {
  const toast = useToast();
  const users = useUsers().data ?? [];
  return (
    <div className="min-h-dvh bg-canvas">
      <TopBar route="signin" className="sticky top-0 z-40" />
      <main className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-12 px-6 py-16 lg:grid-cols-2 lg:gap-16">
        <Reveal>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-ink">Make a profile</h1>
          <p className="mt-3 max-w-md text-ink-muted">
            Share your designs, like and comment on others, and remix them. Profiles are kept in this browser for now.
          </p>
          <div className="mt-8">
            <CreateAccount passwords={false} colorSeed={users.length} />
          </div>
        </Reveal>

        <Reveal delay={0.1}>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">Or continue as</h2>
          <p className="mt-2 text-sm text-ink-muted">Profiles made in this browser, including the sample ones.</p>
          <ul className="mt-6 space-y-2">
            {users.map((u) => (
              <li key={u.id}>
                <button
                  type="button"
                  onClick={() =>
                    actions
                      .signIn(u.id)
                      .then(() => navigate(next(), { replace: true }))
                      .catch((e) => toast.show({ tone: 'error', title: (e as Error).message }))
                  }
                  className="group flex w-full items-center gap-3 rounded-lg border border-line bg-surface-raised p-3 text-left transition-[border-color,box-shadow,translate] duration-150 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-float focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <Avatar user={u} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{u.name}</span>
                    <span className="block truncate text-xs text-ink-muted">@{u.handle}{u.bio ? ` · ${u.bio}` : ''}</span>
                  </span>
                  <ArrowRight className="size-4 text-ink-faint transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-ink" strokeWidth={1.75} />
                </button>
              </li>
            ))}
          </ul>
        </Reveal>
      </main>
    </div>
  );
};
