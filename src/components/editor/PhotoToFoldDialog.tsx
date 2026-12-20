import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileDown, FolderOpen, ImagePlus, RotateCcw, Sparkles, X } from 'lucide-react';
import { prepareFold, type PreparedFold } from '../../engine/fold/prepare';
import { Button } from '../ui/Button';
import { Callout } from '../ui/Callout';
import { CreaseLegend } from '../ui/CreaseLegend';
import { Dialog } from '../ui/Dialog';
import { TextField } from '../ui/Field';
import { CreaseThumbnail } from '../ui/Thumbnails';
import { cn } from '../ui/cn';

const MAX_DIM = 1600;
const MAX_PNG_BYTES = 1.5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

interface PickedImage {
  name: string;
  dataUrl: string;
  base64: string;
  mimeType: string;
  width: number;
  height: number;
}

/** Downscale huge photos so requests stay sharp and well under serverless body limits. */
async function readImageForApi(file: File): Promise<PickedImage> {
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error('Please choose a PNG, JPEG, WebP, or GIF image.');
  }
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read that image file.'));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('That file does not look like a valid image.'));
    el.src = rawUrl;
  });

  const needsResize = img.naturalWidth > MAX_DIM || img.naturalHeight > MAX_DIM;
  const keepOriginal = !needsResize && (file.type !== 'image/png' || file.size <= MAX_PNG_BYTES) && file.size <= 4 * 1024 * 1024;

  let outUrl = rawUrl;
  let mimeType = file.type;
  let width = img.naturalWidth;
  let height = img.naturalHeight;

  if (!keepOriginal) {
    const scale = Math.min(1, MAX_DIM / Math.max(img.naturalWidth, img.naturalHeight));
    width = Math.max(1, Math.round(img.naturalWidth * scale));
    height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not prepare the image in this browser.');
    ctx.drawImage(img, 0, 0, width, height);
    mimeType = file.type === 'image/png' && file.size <= MAX_PNG_BYTES ? 'image/png' : 'image/jpeg';
    outUrl = mimeType === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9);
  }

  const base64 = outUrl.slice(outUrl.indexOf(',') + 1);
  return { name: file.name, dataUrl: outUrl, base64, mimeType, width, height };
}

function downloadFold(prepared: PreparedFold, fallbackName: string) {
  const title = prepared.report.title || fallbackName.replace(/\.[^.]+$/, '') || 'traced-pattern';
  const fileName = `${title.replace(/[\\/:*?"<>|]+/g, ' ').trim()}.fold`;
  const blob = new Blob([JSON.stringify(prepared.fold, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export interface PhotoToFoldDialogProps {
  open: boolean;
  onClose: () => void;
  onOpenFold: (prepared: PreparedFold, label: string) => void;
}

export const PhotoToFoldDialog: React.FC<PhotoToFoldDialogProps> = ({ open, onClose, onOpenFold }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<PickedImage | null>(null);
  const [notes, setNotes] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PreparedFold | null>(null);

  const reset = useCallback(() => {
    setImage(null);
    setNotes('');
    setDragOver(false);
    setBusy(false);
    setError(null);
    setResult(null);
  }, []);

  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setResult(null);
    try {
      setImage(await readImageForApi(file));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const convert = async () => {
    if (!image || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch('/api/trace-crease-pattern', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: image.base64,
          mimeType: image.mimeType,
          notes: notes.trim() || undefined,
        }),
      });
      let data: { fold?: unknown; error?: string } = {};
      try {
        data = (await res.json()) as typeof data;
      } catch {
        /* non-JSON response */
      }
      if (!res.ok || !data.fold) {
        throw new Error(data.error || `Conversion failed (HTTP ${res.status}).`);
      }
      setResult(prepareFold(data.fold));
    } catch (e) {
      setError((e as Error).message || 'Could not convert that photo right now.');
    } finally {
      setBusy(false);
    }
  };

  const creaseCount = result ? result.fold.edges_assignment.filter((a) => a === 'M' || a === 'V').length : 0;
  const issueCount = result ? result.report.issues.filter((i) => i.kind === 'impossible').length : 0;
  const repairedCount = result ? result.report.issues.filter((i) => i.kind === 'repaired').length : 0;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Photo to .fold"
      description="Upload a photo or diagram of a crease pattern to convert it into a .fold file with Gemini."
      className="max-w-lg"
      footer={
        result ? (
          <>
            <Button variant="ghost" icon={RotateCcw} onClick={() => setResult(null)}>
              Try again
            </Button>
            <Button icon={FileDown} onClick={() => downloadFold(result, image?.name ?? 'pattern')}>
              Download .fold
            </Button>
            <Button
              variant="primary"
              icon={FolderOpen}
              onClick={() => {
                onOpenFold(result, result.report.title ?? `${(image?.name ?? 'photo').replace(/\.[^.]+$/, '')}.fold`);
                onClose();
              }}
            >
              Open in viewer
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" icon={Sparkles} disabled={!image || busy} onClick={() => void convert()}>
              {busy ? 'Converting…' : 'Convert to .fold'}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {busy && (
          <div className="h-0.5 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-label="Converting photo to crease pattern">
            <div className="h-full w-2/5 animate-progress bg-accent" />
          </div>
        )}

        {error && (
          <Callout tone="danger" title="Couldn’t convert photo">
            {error}
          </Callout>
        )}

        {result ? (
          <div className="space-y-3">
            <div className="flex flex-col items-center gap-3 rounded-lg border border-line bg-viewer p-4">
              <CreaseThumbnail fold={result.fold} className="aspect-square w-full max-w-60 rounded-sm border border-line" weight={1.1} creasesOnly={false} title={result.report.title ?? 'Generated crease pattern'} />
              <CreaseLegend />
            </div>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-semibold text-ink">{result.report.title ?? 'Traced crease pattern'}</span>
              <span className="text-xs tabular-nums text-ink-muted">{creaseCount.toLocaleString()} creases</span>
            </div>
            {issueCount > 0 && (
              <Callout title={`${issueCount} ${issueCount === 1 ? 'issue' : 'issues'} found in File check`}>
                You can still open it in the viewer to inspect it and download the .fold file.
              </Callout>
            )}
            {issueCount === 0 && repairedCount > 0 && (
              <Callout tone="info" title={`Automatically cleaned up ${repairedCount} ${repairedCount === 1 ? 'detail' : 'details'}`}>
                Open it in the viewer to see the full File check report.
              </Callout>
            )}
          </div>
        ) : (
          <>
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                void pickFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            {image ? (
              <div className="rounded-lg border border-line bg-sunken p-3">
                <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-md bg-viewer">
                  <img src={image.dataUrl} alt={`Preview of ${image.name}`} className="max-h-full max-w-full object-contain" />
                  <button
                    type="button"
                    aria-label="Remove photo"
                    disabled={busy}
                    onClick={() => {
                      setImage(null);
                      setError(null);
                    }}
                    className="absolute right-2 top-2 grid size-7 place-items-center rounded-md border border-line bg-surface-raised text-ink-muted shadow-float hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
                  >
                    <X className="size-4" strokeWidth={1.75} />
                  </button>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-ink-muted">
                  <span className="truncate font-medium text-ink">{image.name}</span>
                  <span className="shrink-0 tabular-nums">{image.width}×{image.height}</span>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  void pickFile(e.dataTransfer.files?.[0]);
                }}
                className={cn(
                  'flex flex-col items-center gap-3 rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors duration-150',
                  dragOver ? 'border-focus bg-surface' : 'border-valley/50 bg-sunken/50',
                )}
              >
                <ImagePlus className="size-5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
                <p className="text-sm text-ink-muted">Drop a crease pattern photo here, or choose one</p>
                <Button size="sm" onClick={() => inputRef.current?.click()}>
                  Choose photo
                </Button>
              </div>
            )}

            <TextField
              label="Notes (optional)"
              value={notes}
              maxLength={300}
              disabled={busy}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. red = mountain, blue = valley, 4x4 grid"
              hint="Works best on clear, flat top-down diagrams. Complex patterns may need a quick review in File check."
            />
          </>
        )}
      </div>
    </Dialog>
  );
};
