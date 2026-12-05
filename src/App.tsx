import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from './components/ui/Toast';
import { queryClient } from './store';
import { CreasePatternPage } from './pages/CreasePatternPage';
import { CreatePage } from './pages/CreatePage';
import { DesignPage } from './pages/DesignPage';
import { ExplorePage } from './pages/ExplorePage';
import { LandingPage } from './pages/LandingPage';
import { LearnPage } from './pages/LearnPage';
import { ProfilePage } from './pages/ProfilePage';
import { SignInPage } from './pages/SignInPage';
import { useRoute, type RouteInfo } from './router';
import { usePrefs } from './prefs';
import { focusMain } from './focus';

/**
 * The pages:
 * - Home: what this is, and the way into each mode.
 * - Learn: step-by-step designs with captions, one fold at a time (beginners).
 * - Crease pattern: open any .fold crease pattern or folded form, fold it exactly, grab and
 *   inspect it (experienced folders).
 * - Explore, a design's page, profiles, sign-in, and Create (the design editor): sharing. The
 *   data lives in this browser for now (src/store).
 */
function page(route: RouteInfo): React.ReactNode {
  switch (route.name) {
    case 'learn': return <LearnPage />;
    case 'creasePattern': return <CreasePatternPage />;
    case 'explore': return <ExplorePage />;
    case 'design': return <DesignPage id={route.id!} />;
    case 'profile': return <ProfilePage handle={route.id!} />;
    case 'create': return <CreatePage id={route.id} />;
    case 'signin': return <SignInPage />;
    default: return <LandingPage />;
  }
}

export const App: React.FC = () => {
  const route = useRoute();
  const prefs = usePrefs();
  const key = `${route.name}/${route.id ?? ''}?${route.search ?? ''}`;
  const pageRef = useRef<HTMLDivElement>(null);
  const firstKey = useRef(key);
  const [announcement, setAnnouncement] = useState('');

  // On every page change after the first: focus the new page and say which page it is (a hash
  // change doesn't tell a screen reader anything by itself).
  useEffect(() => {
    if (key === firstKey.current) return;
    firstKey.current = '';
    window.scrollTo(0, 0);
    const t = window.setTimeout(() => {
      if (pageRef.current) focusMain(pageRef.current);
      setAnnouncement(document.title.replace(/ · Origami$/, ''));
    }, 60);
    return () => window.clearTimeout(t);
  }, [key]);

  return (
    // reducedMotion: "user" follows the system (opacity fades stay, movement goes); the Display
    // setting can force it either way
    <QueryClientProvider client={queryClient}>
    <MotionConfig reducedMotion={prefs.motion === 'reduce' ? 'always' : prefs.motion === 'full' ? 'never' : 'user'}>
      <ToastProvider>
        {/* popLayout: the old page is lifted out while the new one comes in, so the top bar's
            current-page tab can slide from one to the other */}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={key}
            ref={pageRef}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.32, ease: [0.2, 0.8, 0.2, 1] } }}
            exit={{ opacity: 0, transition: { duration: 0.16 } }}
            className="w-full"
          >
            {page(route)}
          </motion.div>
        </AnimatePresence>
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {announcement}
        </div>
      </ToastProvider>
    </MotionConfig>
    </QueryClientProvider>
  );
};

export default App;
