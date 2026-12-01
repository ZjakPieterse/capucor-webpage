'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Loader2, Check, Type, PenLine, Upload, Eraser, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { SignProposalSchema } from '@/lib/validations';
import { signatureFont } from '@/lib/signatureFont';
import { siteConfig } from '@/config/site';
import { RENDER_COLORS } from '@/config/renderColors';

type SignMethod = 'typed' | 'drawn' | 'uploaded';

// Local schema for the typed fields; the full payload (incl. the generated
// image) is validated against SignProposalSchema before posting, and again on
// the server. Messages and bounds match SignProposalSchema.
const DetailsSchema = z.object({
  signatureName: z.string().min(2, 'Please type your full name').max(120, 'Name is too long'),
});
type DetailsValues = z.infer<typeof DetailsSchema>;
const DETAIL_FIELDS = ['signatureName'] as const;

const CANVAS_W = 600;
const CANVAS_H = 200;
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // pre-downscale guard
const UPLOAD_MAX_WIDTH = 600;
const SLOW_REFRESH_MS = 15_000;

const METHODS: { value: SignMethod; label: string; icon: typeof Type }[] = [
  { value: 'typed', label: 'Type', icon: Type },
  { value: 'drawn', label: 'Draw', icon: PenLine },
  { value: 'uploaded', label: 'Upload', icon: Upload },
];

// The form no longer asks for the registered name or number (Zjak, 2026-11-07):
// the signer binds the business named in the proposal, shown above the
// signature, and onboarding checks the registered details against CIPC.
// The package and extras chosen above it (options proposals, PR 3) go with
// the signature; the server keeps only what the frozen snapshot prices.
export function ProposalSignForm({
  token,
  defaultName,
  businessName,
  tierSlug,
  addons,
}: {
  token: string;
  defaultName: string;
  businessName: string;
  tierSlug?: string;
  addons?: string[];
}) {
  const [method, setMethod] = useState<SignMethod>('typed');
  const [consentGiven, setConsentGiven] = useState(false);
  const [consentError, setConsentError] = useState('');
  const [authorityConfirmed, setAuthorityConfirmed] = useState(false);
  const [authorityError, setAuthorityError] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  // The signed card normally gives way to the next steps within seconds. If
  // the refresh hangs, offer a reload after 15 s: the signature is saved, and
  // a reload shows the signed page (verifier note, Zjak 2026-12-01).
  const [slowRefresh, setSlowRefresh] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setSlowRefresh(true), SLOW_REFRESH_MS);
    return () => window.clearTimeout(t);
  }, [done]);
  const router = useRouter();

  // Drawn signature
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasDrawnRef = useRef(false);

  // Uploaded signature (already normalised to a PNG data URL)
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState('');

  const {
    register,
    trigger,
    getValues,
    formState: { errors },
  } = useForm<DetailsValues>({
    resolver: zodResolver(DetailsSchema),
    mode: 'onTouched',
    defaultValues: {
      signatureName: defaultName ?? '',
    },
  });
  // Mirror the name field into local state so the typed preview stays reactive
  // without RHF's watch() (which the React Compiler can't memoize safely).
  const [typedName, setTypedName] = useState(defaultName ?? '');
  const nameField = register('signatureName');

  // Paint a fresh white canvas + reset the pen. Baking a white background into
  // the bitmap means the exported PNG reads on any theme (and in email).
  const initCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = RENDER_COLORS.signatureCanvas.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = RENDER_COLORS.signatureCanvas.ink;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    hasDrawnRef.current = false;
  }, []);

  useEffect(() => {
    if (method === 'drawn') initCanvas();
  }, [method, initCanvas]);

  function getPos(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    drawingRef.current = true;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    // Tiny segment so a single tap leaves a visible dot.
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
    hasDrawnRef.current = true;
    setFormError(null);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  function handlePointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    drawingRef.current = false;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* pointer already released */
    }
  }

  function changeMethod(next: SignMethod) {
    setMethod(next);
    setFormError(null);
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    setUploadError('');
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setUploadError('Please upload a PNG or JPG image.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('That image is too large. Please use one under 8 MB.');
      return;
    }
    try {
      setUploadedImage(await normalizeImageFile(file));
    } catch {
      setUploadError('We could not read that image. Please try another.');
    }
  }

  async function buildSignatureImage(name: string): Promise<string | null> {
    if (method === 'typed') return renderTypedSignature(name);
    if (method === 'drawn') {
      if (!hasDrawnRef.current) {
        setFormError('Please draw your signature in the box.');
        return null;
      }
      return canvasRef.current?.toDataURL('image/png') ?? null;
    }
    if (!uploadedImage) {
      setUploadError('Please choose an image of your signature.');
      return null;
    }
    return uploadedImage;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const detailsOk = await trigger([...DETAIL_FIELDS]);
    // Show every missing tick at once, not one per attempt.
    setAuthorityError(authorityConfirmed ? '' : 'Please confirm that you may sign for this business.');
    setConsentError(consentGiven ? '' : 'Please confirm before signing.');
    if (!detailsOk || !authorityConfirmed || !consentGiven) return;

    const name = getValues('signatureName').trim();

    let imageDataUrl: string | null;
    try {
      imageDataUrl = await buildSignatureImage(name);
    } catch {
      setFormError('We could not prepare your signature. Please try again.');
      return;
    }
    if (!imageDataUrl) return; // method-specific error already set

    const payload = {
      token,
      signatureName: name,
      method,
      imageDataUrl,
      consentGiven: true as const,
      authorityConfirmed: true as const,
      ...(tierSlug && { tierSlug, addons: addons ?? [] }),
      website: '',
    };
    const parsed = SignProposalSchema.safeParse(payload);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please check your details and try again.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/proposals/sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error ?? 'We could not record your signature. Please try again.');
      }
      // Signed in this one request (no confirm email, decision 2026-11-30).
      // Re-render the page from the server: a signed proposal shows the signed
      // moment (the four next steps), the same view as any later visit.
      // The "That's signed" card stays where the form was while the page
      // re-renders (PR 6 N2: jumping to the top showed the unsigned document
      // for a moment); SignedMoment scrolls to the top once it has arrived.
      setDone(true);
      router.refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="rounded-2xl border border-primary/30 bg-primary/[0.04] p-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Check className="h-6 w-6" />
        </div>
        <p className="text-base font-semibold">That&rsquo;s signed</p>
        <p className="mt-1.5 text-sm text-muted-foreground">Loading your next steps&hellip;</p>
        {slowRefresh && (
          <p className="mt-3 text-sm text-muted-foreground">
            Taking a while? Your signature is saved.{' '}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="cursor-pointer text-foreground underline underline-offset-2"
            >
              Reload this page
            </button>
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-primary/30 bg-primary/[0.03] p-5">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <PenLine className="h-4 w-4 text-primary" />
        Accept and sign
      </div>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Type, draw, or upload your signature to accept this proposal. No payment is required to get started.
      </p>

      <form onSubmit={onSubmit} className="mt-4 space-y-4" noValidate>
        {/* Who is bound: the business named in the proposal (Zjak, 2026-11-07).
            Onboarding checks the registered name and number against CIPC. */}
        <div>
          <p className="text-sm text-muted-foreground">You&apos;re signing for</p>
          <p className="mt-0.5 text-base font-semibold text-foreground">{businessName}</p>
        </div>
        {/* Method chooser */}
        <p className="border-t border-border pt-4 text-sm font-semibold text-foreground">Your signature</p>
        <div className="grid grid-cols-3 gap-2">
          {METHODS.map((m) => {
            const active = method === m.value;
            return (
              <Button
                key={m.value}
                type="button"
                variant={active ? 'default' : 'outline'}
                aria-pressed={active}
                onClick={() => changeMethod(m.value)}
                className="gap-1.5"
              >
                <m.icon className="h-4 w-4" />
                {m.label}
              </Button>
            );
          })}
        </div>

        {/* Printed name (all methods) */}
        <div>
          <Label htmlFor="signatureName" className="mb-1.5 block text-sm">
            Full name
          </Label>
          <Input
            id="signatureName"
            type="text"
            autoComplete="name"
            placeholder="As it should appear on the agreement"
            aria-invalid={errors.signatureName ? 'true' : undefined}
            aria-describedby={errors.signatureName ? 'signatureName-error' : undefined}
            {...nameField}
            onChange={(e) => {
              nameField.onChange(e);
              setTypedName(e.target.value);
            }}
          />
          {errors.signatureName && <p id="signatureName-error" className="mt-1 text-xs text-destructive">{errors.signatureName.message}</p>}
        </div>

        {/* Method-specific input */}
        {method === 'typed' && (
          <div>
            <Label className="mb-1.5 block text-sm">Preview</Label>
            <div className="flex min-h-[96px] items-center justify-center overflow-hidden rounded-lg border border-input bg-white px-4">
              <span
                className={`${signatureFont.className} text-5xl leading-none text-slate-900`}
                aria-hidden={!typedName}
              >
                {typedName?.trim() ? typedName : 'Your signature'}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Your typed name becomes your signature.</p>
          </div>
        )}

        {method === 'drawn' && (
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <Label className="block text-sm">Draw your signature</Label>
              <Button type="button" variant="ghost" size="sm" onClick={initCanvas} className="gap-1.5">
                <Eraser className="h-3.5 w-3.5" />
                Clear
              </Button>
            </div>
            <canvas
              ref={canvasRef}
              width={CANVAS_W}
              height={CANVAS_H}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="w-full touch-none rounded-lg border border-input bg-white"
              style={{ aspectRatio: '3 / 1' }}
            />
            <p className="mt-1 text-xs text-muted-foreground">Use your mouse, trackpad, or finger.</p>
          </div>
        )}

        {method === 'uploaded' && (
          <div>
            <Label htmlFor="signatureUpload" className="mb-1.5 block text-sm">
              Upload an image (PNG or JPG)
            </Label>
            <Input
              id="signatureUpload"
              type="file"
              accept="image/png,image/jpeg"
              onChange={handleFile}
              aria-invalid={uploadError ? 'true' : undefined}
            />
            {uploadedImage && (
              <div className="mt-2 flex items-center justify-center overflow-hidden rounded-lg border border-input bg-white p-2">
                {/* Local preview of the user's own normalised image. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={uploadedImage} alt="Your signature" className="max-h-24" />
              </div>
            )}
            {uploadError && <p className="mt-1 text-xs text-destructive">{uploadError}</p>}
          </div>
        )}

        {/* Authority to sign (required). */}
        <div className="space-y-1.5">
          <div className="flex items-start gap-3">
            <Checkbox
              id="sign-authority"
              checked={authorityConfirmed}
              onCheckedChange={(val) => {
                setAuthorityConfirmed(val === true);
                if (val) setAuthorityError('');
              }}
              className="mt-0.5"
              aria-required="true"
              aria-describedby={authorityError ? 'sign-authority-error' : undefined}
            />
            <Label htmlFor="sign-authority" className="cursor-pointer text-sm leading-relaxed text-muted-foreground">
              I am authorised to sign for this business.
            </Label>
          </div>
          {authorityError && (
            <p id="sign-authority-error" className="pl-7 text-sm text-destructive">
              {authorityError}
            </p>
          )}
        </div>

        {/* Affirmation */}
        <div className="space-y-1.5">
          <div className="flex items-start gap-3">
            <Checkbox
              id="sign-consent"
              checked={consentGiven}
              onCheckedChange={(val) => {
                setConsentGiven(val === true);
                if (val) setConsentError('');
              }}
              className="mt-0.5"
              aria-required="true"
              aria-describedby={consentError ? 'sign-consent-error' : undefined}
            />
            <Label htmlFor="sign-consent" className="cursor-pointer text-sm leading-relaxed text-muted-foreground">
              I agree to this proposal and its terms, and I accept the signature above as my electronic signature.
            </Label>
          </div>
          {consentError && (
            <p id="sign-consent-error" className="pl-7 text-sm text-destructive">
              {consentError}
            </p>
          )}
        </div>

        {formError && (
          <p className="rounded-md border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">
            {formError}
          </p>
        )}

        {/* What happens next, with when (proposal-journey §5). */}
        <p className="text-sm leading-relaxed text-muted-foreground">
          After you sign, your copy comes by email and we&rsquo;ll be in touch within 2 business days.
        </p>

        <Button type="submit" size="lg" disabled={submitting} className="gradient-cta w-full gap-2">
          <span className="relative z-[2] inline-flex items-center gap-2">
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Signing...
              </>
            ) : (
              <>
                <PenLine className="h-4 w-4" />
                {/* One signing verb across the journey (Zjak, 2026-12-01). */}
                Accept and sign
              </>
            )}
          </span>
        </Button>
        {/* Signing takes 10–18 s live (PR 6 N2, Zjak 2026-12-01): say how long. */}
        <p role="status" aria-live="polite" className="text-center text-sm text-muted-foreground">
          {submitting ? 'This takes up to 20 seconds. Please keep this page open.' : ''}
        </p>

        <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-muted-foreground">
          <ShieldCheck className="h-3 w-3 text-primary" />
          Prefer to talk first?{' '}
          <a
            href={siteConfig.links.booking}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline underline-offset-2"
          >
            Book a call
          </a>
        </p>
      </form>
    </div>
  );
}

// ── Image helpers (browser-only; this is a client component) ──────────────

async function renderTypedSignature(name: string): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');

  ctx.fillStyle = RENDER_COLORS.signatureCanvas.background;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  const family = signatureFont.style.fontFamily;
  // Make sure the handwriting face is loaded before we measure/draw it.
  try {
    await document.fonts.load(`64px ${family}`);
    await document.fonts.ready;
  } catch {
    /* fall back to the generic the family list already includes */
  }

  ctx.fillStyle = RENDER_COLORS.signatureCanvas.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let size = 72;
  ctx.font = `600 ${size}px ${family}`;
  while (size > 24 && ctx.measureText(name).width > CANVAS_W - 48) {
    size -= 4;
    ctx.font = `600 ${size}px ${family}`;
  }
  ctx.fillText(name, CANVAS_W / 2, CANVAS_H / 2);
  return canvas.toDataURL('image/png');
}

function normalizeImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('decode failed'));
      img.onload = () => {
        const scale = Math.min(1, UPLOAD_MAX_WIDTH / img.width);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('canvas unavailable'));
        ctx.fillStyle = RENDER_COLORS.signatureCanvas.background;
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
