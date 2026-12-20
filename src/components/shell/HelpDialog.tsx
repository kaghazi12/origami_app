import React, { useEffect, useState } from 'react';
import { CircleHelp, Compass } from 'lucide-react';
import { setPrefs, usePrefs, CONTRAST_PAPER, type Prefs } from '../../prefs';
import { theme } from '../../theme';
import { Button, IconButton } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Kbd } from '../ui/Kbd';
import { SegmentedControl } from '../ui/SegmentedControl';
import { PaperSwatch } from '../ui/Thumbnails';
import { isTypingTarget } from '../ui/ShortcutsButton';
import { CreaseLineSample } from '../ui/CreaseLegend';
import { QuickTour, type TourMode } from './QuickTour';

type Tab = 'display' | 'symbols' | 'keys';

/**
 * Help, on every page (top bar): display settings (motion, text size, high-contrast paper), how to
 * read the diagrams, and every keyboard shortcut. Opens with F1 too.
 */
export const HelpButton: React.FC = () => {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F1' && !isTypingTarget(e.target)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <IconButton label="Help and display settings" shortcut="F1" icon={CircleHelp} tooltipAlign="end" onClick={() => setOpen(true)} />
      <HelpDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
};

export const HelpDialog: React.FC<{ open: boolean; onClose: () => void; initialTab?: Tab }> = ({ open, onClose, initialTab = 'display' }) => {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [tourMode, setTourMode] = useState<TourMode | null>(null);
  return (
    <>
    <Dialog open={open} onClose={onClose} title="Help" className="max-w-lg">
      <SegmentedControl<Tab>
        label="Help section"
        className="w-full"
        value={tab}
        onChange={setTab}
        segments={[
          { value: 'display', label: 'Display' },
          { value: 'symbols', label: 'Diagram symbols' },
          { value: 'keys', label: 'Keyboard' },
        ]}
      />
      <div className="mt-5 max-h-[60vh] overflow-y-auto pr-1">
        {tab === 'display' && (
          <DisplaySettings
            onStartTour={() => {
              const isCrease = typeof window !== 'undefined' && window.location.pathname.startsWith('/crease-pattern');
              onClose();
              setTourMode(isCrease ? 'creasePattern' : 'learn');
            }}
          />
        )}
        {tab === 'symbols' && <Symbols />}
        {tab === 'keys' && <Keys />}
      </div>
    </Dialog>
    <QuickTour open={tourMode !== null} onClose={() => setTourMode(null)} mode={tourMode ?? 'learn'} />
    </>
  );
};

const Setting: React.FC<{ title: string; detail: string; children: React.ReactNode }> = ({ title, detail, children }) => (
  <div className="space-y-2 border-b border-line pb-5 last:border-0 last:pb-0">
    <div>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <p className="mt-0.5 text-sm text-ink-muted">{detail}</p>
    </div>
    {children}
  </div>
);

const DisplaySettings: React.FC<{ onStartTour: () => void }> = ({ onStartTour }) => {
  const p = usePrefs();
  return (
    <div className="space-y-5">
      <Setting title="New here?" detail="A quick guide to the controls, crease symbols, and camera tips.">
        <Button icon={Compass} size="sm" onClick={onStartTour}>
          Take a quick tour
        </Button>
      </Setting>
      <Setting title="Appearance" detail="Choose light washi paper, dark indigo paper, or match your device. Kept across refreshes.">
        <SegmentedControl<Prefs['theme']>
          label="Appearance"
          size="sm"
          className="w-full"
          value={p.theme}
          onChange={(themePref) => setPrefs({ theme: themePref })}
          segments={[
            { value: 'system', label: 'Like my device' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </Setting>
      <Setting title="Motion" detail="Less motion keeps the folding but drops page and panel animations, and steps jump instead of easing.">
        <SegmentedControl<Prefs['motion']>
          label="Motion"
          size="sm"
          className="w-full"
          value={p.motion}
          onChange={(motion) => setPrefs({ motion })}
          segments={[
            { value: 'system', label: 'Like my device' },
            { value: 'reduce', label: 'Less motion' },
            { value: 'full', label: 'Full motion' },
          ]}
        />
      </Setting>
      <Setting title="Text size" detail="Makes all text and controls bigger on this site. Browser zoom works too.">
        <SegmentedControl<Prefs['textSize']>
          label="Text size"
          size="sm"
          className="w-full"
          value={p.textSize}
          onChange={(textSize) => setPrefs({ textSize })}
          segments={[
            { value: 'default', label: 'Default' },
            { value: 'large', label: 'Large' },
            { value: 'larger', label: 'Larger' },
          ]}
        />
      </Setting>
      <Setting
        title="Paper colours"
        detail="High contrast shows every model in near-black and white, so the two sides of the paper are easy to tell apart whatever your colour vision."
      >
        <SegmentedControl<Prefs['paper']>
          label="Paper colours"
          size="sm"
          className="w-full"
          value={p.paper}
          onChange={(paper) => setPrefs({ paper })}
          segments={[
            {
              value: 'design',
              label: (
                <span className="inline-flex items-center gap-2">
                  <PaperSwatch front={theme.paperBack} back={theme.paperFront} className="size-4" /> As designed
                </span>
              ),
            },
            {
              value: 'contrast',
              label: (
                <span className="inline-flex items-center gap-2">
                  <PaperSwatch front={CONTRAST_PAPER.front} back={CONTRAST_PAPER.back} className="size-4" /> High contrast
                </span>
              ),
            },
          ]}
        />
      </Setting>
      <p className="text-xs text-ink-muted">Settings are kept in this browser.</p>
    </div>
  );
};

const Symbols: React.FC = () => (
  <div className="space-y-5 text-sm">
    <p className="text-ink-muted">
      Creases are told apart by their line pattern as well as their colour, so they read the same in any colour vision and in black and white.
    </p>
    <dl className="space-y-4">
      <SymbolRow kind="valley" term="Valley fold" detail="Dashed line. Fold the paper toward you, so the crease sinks like a valley." />
      <SymbolRow kind="mountain" term="Mountain fold" detail="Dash and dot. Fold the paper away from you, so the crease rises like a ridge." />
      <SymbolRow kind="edge" term="Paper edge" detail="Solid dark line." />
      <SymbolRow kind="flat" term="Flat crease" detail="Thin solid line: creased before, lying flat now." />
    </dl>
    <div className="space-y-2 border-t border-line pt-4">
      <h3 className="font-semibold text-ink">In the design editor</h3>
      <ul className="list-disc space-y-1 pl-5 text-ink-muted">
        <li>The side of the paper that moves is shaded and hatched with diagonal lines, and its point is marked with a filled circle.</li>
        <li>A crease you have set in a collapse gets a wide halo behind it.</li>
        <li>The step being changed is highlighted in the step list and its number is read out as the current step.</li>
      </ul>
    </div>
  </div>
);

const SymbolRow: React.FC<{ kind: 'valley' | 'mountain' | 'edge' | 'flat'; term: string; detail: string }> = ({ kind, term, detail }) => (
  <div className="flex items-start gap-4">
    <CreaseLineSample kind={kind} className="mt-1.5" />
    <div>
      <dt className="font-medium text-ink">{term}</dt>
      <dd className="text-ink-muted">{detail}</dd>
    </div>
  </div>
);

const KEYS: { title: string; rows: { keys: string[]; label: string }[] }[] = [
  {
    title: 'Everywhere',
    rows: [
      { keys: ['Tab'], label: 'Move between controls (the first stop skips to the content)' },
      { keys: ['F1'], label: 'This help' },
      { keys: ['?'], label: 'Shortcuts for the page you’re on' },
      { keys: ['Esc'], label: 'Close a dialog or menu' },
    ],
  },
  {
    title: 'Learn',
    rows: [
      { keys: ['Space'], label: 'Play or pause' },
      { keys: ['←', '→'], label: 'Previous or next step' },
      { keys: ['Shift', 'Arrows'], label: 'Turn the camera' },
      { keys: ['+', '−'], label: 'Zoom in or out' },
      { keys: ['Home', 'End'], label: 'Flat sheet, finished model' },
      { keys: ['C'], label: 'Show or hide creases' },
    ],
  },
  {
    title: 'Crease pattern',
    rows: [
      { keys: ['Space'], label: 'Play or pause' },
      { keys: ['Arrows'], label: 'Turn the camera' },
      { keys: ['+', '−'], label: 'Zoom in or out' },
      { keys: ['C'], label: 'Make the previewed crease' },
      { keys: ['F'], label: 'Press flat' },
      { keys: ['Ctrl', 'Z'], label: 'Undo' },
      { keys: ['Ctrl', 'Y'], label: 'Redo' },
    ],
  },
  {
    title: 'Design editor',
    rows: [
      { keys: ['Tab'], label: 'Focus the drawing, then:' },
      { keys: ['←', '↑', '→', '↓'], label: 'Move to the nearest point (or side, or crease) that way' },
      { keys: ['Enter'], label: 'Pick it; once the step is complete, add it' },
      { keys: ['Backspace'], label: 'Take back the last point' },
      { keys: ['Esc'], label: 'Clear the drawing' },
      { keys: ['Ctrl', 'Z'], label: 'Undo a change to the steps' },
      { keys: ['Ctrl', 'Shift', 'Z'], label: 'Redo' },
    ],
  },
];

const Keys: React.FC = () => (
  <div className="space-y-5">
    {KEYS.map((g) => (
      <section key={g.title}>
        <h3 className="text-sm font-semibold text-ink">{g.title}</h3>
        <dl className="mt-2 space-y-1.5">
          {g.rows.map((r) => (
            <div key={r.label} className="flex items-center justify-between gap-4 text-sm">
              <dt className="text-ink-muted">{r.label}</dt>
              <dd className="flex shrink-0 gap-1">
                {r.keys.map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    ))}
  </div>
);
