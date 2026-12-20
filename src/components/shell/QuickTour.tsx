import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { CreaseLegend } from '../ui/CreaseLegend';
import { cn } from '../ui/cn';

export type TourMode = 'learn' | 'creasePattern';

interface TourStep {
  title: string;
  body: string;
  extra?: React.ReactNode;
}

const TOURS: Record<TourMode, TourStep[]> = {
  learn: [
    {
      title: 'Pick a design',
      body: 'Use the design picker in the top bar to switch between classic models or open your own .json step file.',
    },
    {
      title: 'Follow each step',
      body: 'Click any step in the sidebar to move straight to it, or use Play, Pause, and the ← / → keys to step smoothly back and forth.',
    },
    {
      title: 'Turn and zoom the view',
      body: 'Drag anywhere to turn the model, scroll to zoom, or use the + / − and Reset view buttons in the corner. Keyboard users can press Shift + arrow keys to turn and + / − to zoom.',
    },
    {
      title: 'Make it easier to see',
      body: 'Open Help (F1) or use the top-bar sun/moon button to switch between light and dark mode, enlarge text, turn on high-contrast black-and-white paper, or slow down motion.',
    },
  ],
  creasePattern: [
    {
      title: 'Open any .fold file',
      body: 'Choose a bundled pattern from the top bar, click Open file, or drag and drop a .fold file anywhere onto the viewer.',
    },
    {
      title: 'Read the crease notation',
      body: 'Creases use line style as well as colour so they stay readable in any colour vision. Turn on Show beside model to view the flat pattern next to the 3D fold.',
      extra: <CreaseLegend className="mt-3" />,
    },
    {
      title: 'Rotate, Grab, or Pin',
      body: 'Rotate is selected by default so dragging anywhere turns the view safely without distorting the paper. Switch to Grab to pull the paper, or Pin to hold a point while creasing.',
    },
    {
      title: 'Zoom, reset, and keyboard controls',
      body: 'Use the + / − and Fit to model buttons in the top-right corner, or press arrow keys to turn the camera and + / − to zoom. Double-click the canvas anytime to re-centre.',
    },
    {
      title: 'Display settings & help',
      body: 'Use the top-bar sun/moon button for light/dark mode, and open Help (F1) for high-contrast paper, larger text, less motion, and all shortcuts.',
    },
  ],
};

/** A compact, keyboard-accessible walkthrough for beginners, launchable from the sidebar or Help. */
export const QuickTour: React.FC<{ open: boolean; onClose: () => void; mode: TourMode }> = ({ open, onClose, mode }) => {
  const steps = TOURS[mode];
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (open) setIndex(0);
  }, [open, mode]);

  const step = steps[index];
  const last = index === steps.length - 1;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={mode === 'learn' ? 'Quick tour: Learn' : 'Quick tour: Crease pattern'}
      description={`Step ${index + 1} of ${steps.length}`}
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {steps.map((_, i) => (
              <span
                key={i}
                className={cn('h-1.5 rounded-full transition-colors', i === index ? 'w-5 bg-accent' : 'w-1.5 bg-line-strong')}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {index > 0 && (
              <Button icon={ArrowLeft} onClick={() => setIndex((i) => i - 1)}>
                Back
              </Button>
            )}
            <Button
              variant="primary"
              icon={last ? Check : undefined}
              onClick={() => (last ? onClose() : setIndex((i) => i + 1))}
            >
              {last ? 'Done' : (
                <>
                  Next
                  <ArrowRight className="size-4" strokeWidth={1.75} />
                </>
              )}
            </Button>
          </div>
        </div>
      }
    >
      <div aria-live="polite" className="space-y-1.5">
        <h3 className="font-display text-lg font-semibold text-ink">{step.title}</h3>
        <p className="text-sm leading-relaxed text-ink-muted">{step.body}</p>
        {step.extra}
      </div>
    </Dialog>
  );
};
