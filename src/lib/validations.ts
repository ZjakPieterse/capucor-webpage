import { z } from 'zod';
import { PAY_FREQUENCIES, PROCESSING, REVIEW_FREQUENCIES } from '@/config/packageParts';
import {
  BOOKS_NOW_OPTIONS,
  NEXT_STEP_OPTIONS,
  SERVICE_OPTIONS,
  TEAM_SIZE_OPTIONS,
  TURNOVER_OPTIONS,
} from '@/config/contactQuestions';

// Calculator state snapshot persisted with a lead. The shape mirrors what the
// pricing calculator writes when a visitor submits a quote/signup/enterprise
// request — tighten here means we reject anything that doesn't match.
export const CalculatorConfigSchema = z.object({
  services: z.array(z.string().min(1)).max(20),
  brackets: z.record(
    z.string(),
    z.union([z.number().int().nonnegative(), z.literal('enterprise')])
  ),
  tier: z.string().min(1).max(50).optional().nullable(),
  hasEnterprise: z.boolean().optional(),
});

export type CalculatorConfig = z.infer<typeof CalculatorConfigSchema>;

// The /contact qualifying answers. The route stores them in leads.config.
export const ContactAnswersSchema = z
  .object({
    turnover: z.enum(TURNOVER_OPTIONS),
    teamSize: z.enum(TEAM_SIZE_OPTIONS),
    services: z.array(z.enum(SERVICE_OPTIONS)).min(1, 'Pick at least one service').max(SERVICE_OPTIONS.length),
    booksNow: z.enum(BOOKS_NOW_OPTIONS),
    // Optional so a page loaded before the two-button form (2026-10-13) can submit.
    nextStep: z.enum(NEXT_STEP_OPTIONS).optional(),
    // Dropped from the form 2026-10-12. Still accepted so a page loaded before
    // that deploy can submit.
    mainReason: z.string().max(100).optional(),
  })
  .strict();

export type ContactAnswers = z.infer<typeof ContactAnswersSchema>;

export const LeadSchema = z.object({
  // Keep in sync with the leads.source CHECK constraint (leads_source_check in
  // supabase/migrations/000_baseline_funnel.sql) and LeadPayload in
  // src/types/index.ts.
  source: z.enum([
    'signup',
    'quote',
    'enterprise',
    'contact',
    'call',
    'proposal',
    'roi',
    'lead_magnet',
  ]),
  name: z.string().min(1, 'Name is required').max(100),
  email: z.string().email('Please enter a valid email address'),
  business: z.string().max(100).optional(),
  phone: z.string().max(20).optional(),
  message: z.string().max(2000).optional(),
  config: CalculatorConfigSchema.optional(),
  answers: ContactAnswersSchema.optional(),
  // No consent field since privacy notice v2 (2026-11-06): replying to an
  // enquiry rests on POPIA s11(1)(b), and the form shows a notice instead of a
  // required checkbox. A page loaded before the deploy may still send
  // consent_given; z.object strips it.
  website: z.string().max(0).optional(), // honeypot — must be empty
});

export type LeadInput = z.infer<typeof LeadSchema>;

// ── Proposal request (the form behind "Send my proposal" on /pricing) ─────
//
// Contract between ProposalForm and /api/proposals: what the visitor
// chose for the one package built from parts, and where to send it. Never a
// price: the server prices the answers from the live brackets. Detailed
// business information is collected at onboarding.

const packageBand = z.number().int().positive().max(9999);

export const ProposalRequestSchema = z.object({
  accounting: z
    .object({
      revenueOrdinal: packageBand,
      transactionsOrdinal: packageBand,
      vatRegistered: z.boolean(),
      processing: z.enum(PROCESSING),
      review: z.enum(REVIEW_FREQUENCIES),
      /** Only a page opened before 2027-01-02 sends it; its bands are then refused as retired. Never used. */
      xeroInvoicing: z.boolean().optional(),
      supplierManagement: z.boolean(),
    })
    .strict()
    .nullable(),
  payroll: z
    .object({
      employeesOrdinal: packageBand,
      frequencies: z
        // Empty since 2026-12-31: the calculator no longer asks, onboarding does.
        .array(z.enum(PAY_FREQUENCIES))
        .max(PAY_FREQUENCIES.length)
        .refine((f) => new Set(f).size === f.length, 'Choose how often you pay your staff.'),
    })
    .strict()
    .nullable(),
  prioritySupport: z.boolean(),
  kpiPulse: z.boolean(),
  personalTaxPeople: z.number().int().min(0).max(10),
  // Contact
  firstName: z.string().trim().min(1, 'First name is required').max(80),
  lastName: z.string().trim().min(1, 'Surname is required').max(80),
  businessName: z.string().trim().min(2, 'Business name is required').max(120),
  email: z.string().email('Enter a valid email address'),
  // Honeypot. No consent field since privacy notice v2 (see LeadSchema).
  website: z.string().max(0).optional(), // honeypot — must be empty
});

export type ProposalRequestInput = z.infer<typeof ProposalRequestSchema>;

// There is no proposal amend / resend (staff proposal tools were removed
// everywhere on 2026-10-07, web-standalone phase 4).

// ── Proposal e-signature (PR7 — /proposal/<token> sign step) ─────────────
//
// Contract between ProposalSignForm and /api/proposals/sign. The signer can
// type, draw, or upload an image of their signature; the client normalises all
// three to a single PNG data URL before posting. We always capture the printed
// legal name alongside the image (POPIA/ECTA audit trail), plus a fresh consent
// affirmation. The opaque proposal token gates the write through the admin client.

// Largest decoded signature image we accept. The client downscales to ~600px,
// so a real signature lands well under this; the cap stops an oversized upload
// from bloating the proposals row. Enforced again server-side by decoded size.
export const MAX_SIGNATURE_BYTES = 512 * 1024;

// Base64 inflates ~4/3, plus the `data:image/png;base64,` prefix. Give the zod
// string cap headroom above MAX_SIGNATURE_BYTES so the precise byte-size check
// in the route (not the char count) is what rejects a too-large image.
const MAX_SIGNATURE_DATA_URL_CHARS = 750_000;

export const SignProposalSchema = z.object({
  token: z.string().min(16, 'This proposal link is invalid.'),
  signatureName: z
    .string()
    .trim()
    .min(2, 'Please type your full name')
    .max(120, 'Name is too long'),
  method: z.enum(['typed', 'drawn', 'uploaded'], {
    message: 'Choose how you would like to sign.',
  }),
  imageDataUrl: z
    .string()
    .regex(/^data:image\/(png|jpeg);base64,/, 'Your signature image is invalid.')
    .max(MAX_SIGNATURE_DATA_URL_CHARS, 'Your signature image is too large.'),
  consentGiven: z.literal(true, {
    message: 'Please confirm before signing.',
  }),
  // Who is bound: the business named in the proposal, set by the server from
  // the proposal row. The form asks no registered name or number (Zjak,
  // 2026-11-07); onboarding checks them against CIPC.
  // No registered address (Zjak, 2026-11-06): notices go to the proposal email
  // (proposalTerms.ts, notices block), and onboarding collects the address.
  authorityConfirmed: z.literal(true, {
    message: 'Please confirm that you may sign for this business.',
  }),
  // The package and extras chosen on the page (options proposals, PR 3). The
  // server keeps only what the frozen snapshot prices, and sign_proposal
  // refuses anything else. Optional so a page loaded before PR 3 still signs
  // its stored package.
  tierSlug: z.string().trim().min(1).max(40).optional(),
  addons: z.array(z.string().max(40)).max(20).optional(),
  website: z.string().max(0).optional(), // honeypot — must be empty
});

export type SignProposalInput = z.infer<typeof SignProposalSchema>;

// The staff client-record schemas (OrgDetailsSchema, ManualSubscriptionSchema,
// CreateClientSchema) left with /internal on 2026-08-02; they never applied here.

// ── POPIA data-subject request (P1) ─────────────────────────────────────
//
// Submitted by a visitor to exercise their POPIA rights of access or
// deletion. Stored in public.data_requests, then a magic-link confirm step
// verifies the email address before we act.

export const DataRequestSchema = z.object({
  email: z.string().email('Please enter a valid email address').max(254),
  request_type: z.enum(['access', 'delete'], {
    message: 'Choose access or delete.',
  }),
  consent_given: z.literal(true, {
    message: 'You must confirm before submitting.',
  }),
  website: z.string().max(0).optional(), // honeypot — must be empty
});

export type DataRequestInput = z.infer<typeof DataRequestSchema>;
