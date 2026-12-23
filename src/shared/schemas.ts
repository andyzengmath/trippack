import { z } from 'zod';
import { DEFAULT_CATEGORIES, normalizeName } from './categories';
import { HTTPS_URL, IMAGE_URL_MAX, PHONE_CHARS, PHONE_MAX, WEBSITE_MAX } from './links';
import { END_BEFORE_START, END_TIME_BEFORE_START } from './messages';
import { isValidDate } from './quantity';
import { ISO_WITH_OFFSET, isValidTimeZone } from './time';

// ---- auth ----

const ownerName = z.string().trim().min(1).max(40);
const challengeId = z.string().min(1).max(100);
/** The WebAuthn response JSON; SimpleWebAuthn validates the rest. */
const credentialResponse = z.looseObject({ id: z.string().min(1).max(1024) });

export const SetupOptionsInput = z.object({ token: z.string().min(1).max(200), name: ownerName });
export type SetupOptionsInput = z.infer<typeof SetupOptionsInput>;

export const RegistrationVerifyInput = z.object({
  challengeId,
  response: credentialResponse,
  deviceName: z.string().trim().max(40).default(''),
});
export type RegistrationVerifyInput = z.infer<typeof RegistrationVerifyInput>;

export const LoginVerifyInput = z.object({ challengeId, response: credentialResponse });
export type LoginVerifyInput = z.infer<typeof LoginVerifyInput>;

export const InviteOptionsInput = z.object({ token: z.string().min(1).max(200), name: ownerName.optional() });
export type InviteOptionsInput = z.infer<typeof InviteOptionsInput>;

export const InviteSessionInput = z.object({ token: z.string().min(1).max(200) });
export type InviteSessionInput = z.infer<typeof InviteSessionInput>;

export const CreateInviteInput = z.object({ forOwnerId: z.string().min(1).max(100).optional() });
export type CreateInviteInput = z.infer<typeof CreateInviteInput>;

export const CreateTokenInput = z.object({ name: z.string().trim().min(1).max(40) });
export type CreateTokenInput = z.infer<typeof CreateTokenInput>;

// ---- modules ----

const SIMPLE_FACTS = ['always', 'has_flight', 'international', 'long_flight', 'has_car', 'kitchen'] as const;

export const QtySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('fixed'), n: z.number().int().min(1).max(99) }),
  z.object({ type: z.literal('per_day'), k: z.number().int().min(-30).max(30) }),
]);

export const ConditionSchema = z.union([
  z.object({ fact: z.enum(SIMPLE_FACTS) }),
  z.object({
    fact: z.literal('country'),
    value: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2}$/)
      .transform((v) => v.toUpperCase()),
  }),
  z.object({ fact: z.literal('tag'), value: z.string().trim().min(1).max(20) }),
  z.object({ fact: z.literal('min_days'), value: z.number().int().min(1).max(365) }),
]);

export const RuleSchema = z.object({
  mode: z.enum(['all', 'any']),
  conditions: z.array(ConditionSchema).max(10),
});

export const itemName = z.string().trim().min(1).max(60);
export const categoryName = z.string().trim().min(1).max(20);
export const noteText = z.string().trim().max(200);
export const perSchema = z.enum(['each', 'group']);
export const visibilitySchema = z.enum(['private', 'public']);
export const kindSchema = z.enum(['pack', 'todo']);
export const phaseSchema = z.enum(['outbound', 'return']);

const customCategories = z
  .array(categoryName)
  .max(10)
  .refine((list) => list.every((c) => !DEFAULT_CATEGORIES.includes(c)), { message: '自定义类别不能和默认类别重名' });

const moduleFields = {
  name: itemName,
  description: z.string().trim().max(200),
  rule: RuleSchema,
  defaultPer: perSchema,
  defaultVisibility: visibilitySchema,
  customCategories,
};

export const ModuleInput = z.object({
  ...moduleFields,
  description: moduleFields.description.default(''),
  customCategories: customCategories.default([]),
});
export type ModuleInput = z.infer<typeof ModuleInput>;

export const ModulePatch = z.object(moduleFields).partial();
export type ModulePatch = z.infer<typeof ModulePatch>;

const moduleItemFields = {
  name: itemName,
  category: categoryName,
  kind: kindSchema,
  per: perSchema.nullable(),
  visibility: visibilitySchema.nullable(),
  qty: QtySchema,
  phase: phaseSchema,
  noReturn: z.boolean().nullable(),
  note: noteText,
};

export const ModuleItemInput = z.object({
  name: itemName,
  category: categoryName,
  kind: kindSchema.default('pack'),
  per: perSchema.nullable().default(null),
  visibility: visibilitySchema.nullable().default(null),
  qty: QtySchema.default({ type: 'fixed', n: 1 }),
  phase: phaseSchema.default('outbound'),
  noReturn: z.boolean().nullable().default(null),
  note: noteText.default(''),
});
export type ModuleItemInput = z.infer<typeof ModuleItemInput>;

export const ModuleItemPatch = z.object(moduleItemFields).partial();
export type ModuleItemPatch = z.infer<typeof ModuleItemPatch>;

// ---- trips ----

export { END_BEFORE_START, END_TIME_BEFORE_START };

const isoDate = z.string().refine(isValidDate, { message: '日期不对' });
export const countryCode = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{2}$/)
  .transform((v) => v.toUpperCase());
const destination = z.object({ city: z.string().trim().max(60), country: countryCode });
const tagList = z
  .array(z.string().trim().min(1).max(20))
  .max(20)
  .transform((tags) => tags.filter((t, i) => tags.findIndex((u) => normalizeName(u) === normalizeName(t)) === i));
export const themeSchema = z.enum(['ski', 'home', 'default']);

export const TravelerInput = z.object({
  id: z.string().min(1).max(100).optional(),
  name: z.string().trim().min(1).max(40),
  ownerId: z.string().min(1).max(100).nullable().optional(),
});
export type TravelerInput = z.infer<typeof TravelerInput>;
export const TravelerListInput = z.array(TravelerInput).min(1).max(20);

const tripFields = {
  name: z.string().trim().min(1).max(80),
  startDate: isoDate,
  endDate: isoDate,
  destinations: z.array(destination).max(10),
  tags: tagList,
  theme: themeSchema.nullable(),
};

export const TripCreateInput = z
  .object({
    ...tripFields,
    destinations: tripFields.destinations.default([]),
    tags: tagList.default([]),
    theme: themeSchema.nullable().default(null),
    travelers: TravelerListInput,
    moduleOverrides: z.record(z.string(), z.enum(['on', 'off'])).default({}),
  })
  .refine((t) => t.endDate >= t.startDate, { message: END_BEFORE_START, path: ['endDate'] });
export type TripCreateInput = z.infer<typeof TripCreateInput>;

/** Dates are re-checked against the stored trip after merging. */
export const TripPatch = z.object(tripFields).partial();
export type TripPatch = z.infer<typeof TripPatch>;

export const ModuleStateInput = z.object({ state: z.enum(['on', 'off', 'auto']) });


const isoWithOffset = z.string().regex(ISO_WITH_OFFSET);
const timeZone = z.string().refine(isValidTimeZone, { message: '时区不对' });

const itineraryFields = {
  type: z.enum(['flight', 'lodging', 'car', 'train', 'ticket', 'other']),
  title: z.string().trim().max(80),
  startAt: isoWithOffset.nullable(),
  endAt: isoWithOffset.nullable(),
  startTz: timeZone.nullable(),
  endTz: timeZone.nullable(),
  fromPlace: z.string().trim().max(80),
  toPlace: z.string().trim().max(80),
  fromCountry: countryCode.nullable(),
  toCountry: countryCode.nullable(),
  address: z.string().trim().max(200),
  vendor: z.string().trim().max(60),
  confirmation: z.string().trim().max(60),
  hasKitchen: z.boolean().nullable(),
  note: z.string().trim().max(500),
  externalRef: z.string().trim().min(1).max(120).nullable(),
  imageUrl: z.string().trim().max(IMAGE_URL_MAX).regex(HTTPS_URL).nullable(),
  phone: z.string().trim().max(PHONE_MAX).regex(PHONE_CHARS),
  website: z.union([z.literal(''), z.string().trim().max(WEBSITE_MAX).regex(HTTPS_URL)]),
};

export const endsAfterStart = (v: { startAt?: string | null; endAt?: string | null }) =>
  !v.startAt || !v.endAt || Date.parse(v.endAt) >= Date.parse(v.startAt);

export const ItineraryInput = z
  .object({
    type: itineraryFields.type,
    title: itineraryFields.title.default(''),
    startAt: itineraryFields.startAt.default(null),
    endAt: itineraryFields.endAt.default(null),
    startTz: itineraryFields.startTz.default(null),
    endTz: itineraryFields.endTz.default(null),
    fromPlace: itineraryFields.fromPlace.default(''),
    toPlace: itineraryFields.toPlace.default(''),
    fromCountry: itineraryFields.fromCountry.default(null),
    toCountry: itineraryFields.toCountry.default(null),
    address: itineraryFields.address.default(''),
    vendor: itineraryFields.vendor.default(''),
    confirmation: itineraryFields.confirmation.default(''),
    hasKitchen: itineraryFields.hasKitchen.default(null),
    note: itineraryFields.note.default(''),
    externalRef: itineraryFields.externalRef.default(null),
    imageUrl: itineraryFields.imageUrl.default(null),
    phone: itineraryFields.phone.default(''),
    website: itineraryFields.website.default(''),
  })
  .refine(endsAfterStart, { message: END_TIME_BEFORE_START, path: ['endAt'] });
export type ItineraryInput = z.infer<typeof ItineraryInput>;

/** End-after-start is re-checked against the stored item after merging. */
export const ItineraryPatch = z.object(itineraryFields).partial();
export type ItineraryPatch = z.infer<typeof ItineraryPatch>;

// ---- trip items ----

export const TripItemInput = z.object({
  name: itemName,
  category: categoryName,
  kind: kindSchema.default('pack'),
  per: perSchema.default('each'),
  visibility: visibilitySchema.default('private'),
  qty: QtySchema.default({ type: 'fixed', n: 1 }),
  phase: phaseSchema.default('outbound'),
  /** Omitted → the category default. */
  noReturn: z.boolean().optional(),
  note: noteText.default(''),
  toBuy: z.boolean().default(false),
  undecided: z.boolean().default(false),
});
export type TripItemInput = z.infer<typeof TripItemInput>;

export const TripItemPatch = z
  .object({
    name: itemName,
    category: categoryName,
    kind: kindSchema,
    per: perSchema,
    visibility: visibilitySchema,
    qty: QtySchema,
    phase: phaseSchema,
    noReturn: z.boolean(),
    note: noteText,
    assigneeId: z.string().min(1).max(100).nullable(),
    toBuy: z.boolean(),
    undecided: z.boolean(),
    skip: z.boolean(),
  })
  .partial();
export type TripItemPatch = z.infer<typeof TripItemPatch>;

export const CheckInput = z.object({
  travelerKey: z.string().min(1).max(100),
  legId: z.string().min(1).max(100),
  checked: z.boolean(),
});
export type CheckInput = z.infer<typeof CheckInput>;

export const PromoteInput = z.object({ moduleId: z.string().min(1).max(100) });
export type PromoteInput = z.infer<typeof PromoteInput>;

// ---- settings & backup ----

export const SettingsPatch = z
  .object({ longFlightHours: z.number().int().min(1).max(24), homeCountry: countryCode })
  .partial();
export type SettingsPatch = z.infer<typeof SettingsPatch>;

const exportId = z.string().min(1).max(100);
const upperCountry = z.string().regex(/^[A-Z]{2}$/);
const stamp = z.string().max(40);

const ExportModuleItem = z.strictObject({
  id: exportId,
  moduleId: exportId,
  name: z.string().max(60),
  category: z.string().max(20),
  kind: kindSchema,
  per: perSchema.nullable(),
  visibility: visibilitySchema.nullable(),
  qty: QtySchema,
  phase: phaseSchema,
  noReturn: z.boolean().nullable(),
  note: z.string().max(200),
  sort: z.number().int(),
  deletedAt: stamp.nullable(),
});

const ExportModule = z.strictObject({
  id: exportId,
  name: z.string().max(60),
  description: z.string().max(200),
  rule: RuleSchema,
  defaultPer: perSchema,
  defaultVisibility: visibilitySchema,
  customCategories: z.array(z.string().max(20)).max(20),
  sort: z.number().int(),
  deletedAt: stamp.nullable(),
  items: z.array(ExportModuleItem).max(1000),
});

const ExportTripBundle = z.strictObject({
  trip: z.strictObject({
    id: exportId,
    name: z.string().max(80),
    startDate: isoDate,
    endDate: isoDate,
    destinations: z.array(z.strictObject({ city: z.string().max(60), country: upperCountry })).max(10),
    homeCountry: upperCountry,
    tags: z.array(z.string().max(20)).max(20),
    theme: themeSchema.nullable(),
    moduleOverrides: z.record(z.string(), z.enum(['on', 'off'])),
    createdAt: stamp,
    updatedAt: stamp,
  }),
  travelers: z
    .array(z.strictObject({ id: exportId, tripId: exportId, name: z.string().max(40), ownerId: exportId.nullable(), sort: z.number().int() }))
    .max(50),
  legs: z
    .array(
      z.strictObject({
        id: exportId,
        tripId: exportId,
        kind: z.enum(['outbound', 'move', 'return']),
        name: z.string().max(40),
        sort: z.number().int(),
      }),
    )
    .max(20),
  itinerary: z
    .array(
      z.strictObject({
        id: exportId,
        tripId: exportId,
        type: itineraryFields.type,
        title: z.string().max(80),
        startAt: isoWithOffset.nullable(),
        endAt: isoWithOffset.nullable(),
        startTz: z.string().max(60).nullable(),
        endTz: z.string().max(60).nullable(),
        fromPlace: z.string().max(80),
        toPlace: z.string().max(80),
        fromCountry: upperCountry.nullable(),
        toCountry: upperCountry.nullable(),
        address: z.string().max(200),
        vendor: z.string().max(60),
        confirmation: z.string().max(60),
        travelerIds: z.array(exportId).nullable(),
        hasKitchen: z.boolean().nullable(),
        note: z.string().max(500),
        externalRef: z.string().max(120).nullable(),
        // Backups made before these existed don't have them.
        imageUrl: itineraryFields.imageUrl.default(null),
        phone: itineraryFields.phone.default(''),
        website: itineraryFields.website.default(''),
      }),
    )
    .max(200),
  items: z
    .array(
      z.strictObject({
        id: exportId,
        tripId: exportId,
        legId: exportId,
        sourceModuleId: exportId.nullable(),
        sourceItemId: exportId.nullable(),
        name: z.string().max(60),
        category: z.string().max(20),
        kind: kindSchema,
        per: perSchema,
        visibility: visibilitySchema,
        qty: QtySchema,
        phase: phaseSchema,
        noReturn: z.boolean(),
        note: z.string().max(200),
        assigneeId: exportId.nullable(),
        toBuy: z.boolean(),
        undecided: z.boolean(),
        skip: z.boolean(),
        edited: z.boolean(),
        stale: z.boolean(),
        sort: z.number().int(),
        deletedAt: stamp.nullable(),
      }),
    )
    .max(2000),
  checks: z
    .array(
      z.strictObject({
        tripItemId: exportId,
        travelerKey: z.string().min(1).max(100),
        legId: exportId,
        checkedBy: z.string().max(100).nullable(),
        checkedAt: stamp,
      }),
    )
    .max(10000),
});

/** The backup file: everything except owners' passkeys, sessions, invites and challenges. */
export const ExportDoc = z.strictObject({
  app: z.literal('trippack'),
  version: z.literal(1),
  exportedAt: stamp,
  settings: z.strictObject({ longFlightHours: z.number().int().min(1).max(24), homeCountry: upperCountry }),
  owners: z.array(z.strictObject({ id: exportId, name: z.string().max(40) })).max(20),
  modules: z.array(ExportModule).max(200),
  trips: z.array(ExportTripBundle).max(500),
});
export type ExportDoc = z.infer<typeof ExportDoc>;
