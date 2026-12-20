import React from 'react';
import { motion } from 'motion/react';
import { Moon, Plus, Sun } from 'lucide-react';
import { ROUTES, type Route } from '../../router';
import { setPrefs, useEffectiveTheme } from '../../prefs';
import { UserMenu } from '../community/UserMenu';
import { IconButton, buttonClasses } from '../ui/Button';
import { cn } from '../ui/cn';
import { Wordmark } from './Wordmark';
import { HelpButton } from './HelpDialog';
import { focusMain } from '../../focus';

const NAV: { route: Route; href: string; label: string; short?: string; hint: string }[] = [
  { route: 'learn', href: ROUTES.learn, label: 'Learn', hint: 'Follow a design one fold at a time' },
  { route: 'creasePattern', href: ROUTES.creasePattern, label: 'Crease pattern', short: 'Patterns', hint: 'Open and fold any .fold file' },
  { route: 'explore', href: ROUTES.explore, label: 'Explore', hint: 'Designs people have shared' },
];

interface TopBarProps {
  route: Route;
  /** Page-specific content on the right: the design picker, file actions. */
  children?: React.ReactNode;
  className?: string;
}

/**
 * The one top bar used on every page: wordmark, the modes and Explore, page actions, then
 * Create and your account. The marigold tab under the current page slides between pages (shared
 * layoutId), so the change of page reads as one movement.
 *
 * Below md the page's own controls (design picker, file actions) move to a second row, so nothing
 * is pushed off the screen on phones or with large text.
 */
export const TopBar: React.FC<TopBarProps> = ({ route, children, className }) => {
  const isDark = useEffectiveTheme() === 'dark';
  return (
  <header className={cn('flex shrink-0 flex-wrap items-center gap-x-2 border-b border-line bg-surface px-3 sm:gap-x-4 sm:px-4 xl:gap-x-6 md:h-12 md:flex-nowrap', className)}>
    {/* the first Tab stop: jump past the top bar to the page (the hash router can't use #main) */}
    <button
      type="button"
      onClick={() => focusMain()}
      className="sr-only rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-canvas focus:not-sr-only focus:fixed focus:left-3 focus:top-2 focus:z-[70] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
    >
      Skip to content
    </button>
    <a
      href={ROUTES.home}
      className="flex h-12 items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
      aria-label="Origami home"
    >
      <Wordmark compact />
    </a>
    <nav aria-label="Pages" className="flex h-12 min-w-0 items-stretch gap-0 sm:gap-1">
      {NAV.map((n) => {
        const current = n.route === route || (n.route === 'explore' && (route === 'design' || route === 'profile'));
        return (
          <a
            key={n.route}
            href={n.href}
            title={n.hint}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'relative flex items-center whitespace-nowrap px-1.5 text-sm font-medium transition-colors duration-150 ease-out sm:px-2.5',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus',
              current ? 'text-ink' : 'text-ink-muted hover:text-ink',
            )}
          >
            {n.short ? (
              <>
                <span className="sm:hidden">{n.short}</span>
                <span className="hidden sm:inline">{n.label}</span>
              </>
            ) : (
              n.label
            )}
            {current && (
              <motion.span
                layoutId="topbar-current"
                aria-hidden="true"
                className="absolute inset-x-1.5 -bottom-px h-[3px] rounded-t-sm bg-accent sm:inset-x-2.5"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              />
            )}
          </a>
        );
      })}
    </nav>
    {children && (
      <div className="order-last -mx-3 flex w-[calc(100%+1.5rem)] min-w-0 flex-wrap items-center gap-2 border-t border-line px-3 py-2 sm:-mx-4 sm:w-[calc(100%+2rem)] sm:px-4 md:order-none md:mx-0 md:ml-auto md:w-auto md:flex-nowrap md:border-0 md:p-0">
        {children}
      </div>
    )}
    <div className={cn('ml-auto flex items-center gap-1 sm:gap-2', !!children && 'md:ml-0')}>
      {route !== 'create' && (
        <a href={ROUTES.create} className={buttonClasses('ghost', 'md', 'text-ink max-md:hidden')} title="Make a step-by-step design">
          <Plus className="size-4" strokeWidth={1.75} />
          Create
        </a>
      )}
      <IconButton
        label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        icon={isDark ? Sun : Moon}
        active={isDark}
        tooltipAlign="end"
        onClick={() => setPrefs({ theme: isDark ? 'light' : 'dark' })}
      />
      <HelpButton />
      <UserMenu />
    </div>
  </header>
  );
};
