import { z } from 'zod';
import { normalizeNgPhone } from './utils/phone.js';
import { STATUSES } from './services/trackingService.js';

const text = (min, max, msg) => z.string().trim().min(min, msg).max(max);
export const phoneField = z.string().transform((s, ctx) => {
  const n = normalizeNgPhone(s);
  if (!n) ctx.addIssue({ code: 'custom', message: 'Enter a valid Nigerian phone number' });
  return n ?? '';
});
const optionalEmail = z.union([z.literal(''), z.string().trim().toLowerCase().email('Enter a valid email address')]).optional().transform((v) => v || undefined);
export const password = z.string().min(10, 'Use at least 10 characters').max(72, 'Use 72 characters or fewer');

export const loginSchema = z.object({ email: z.string().trim().toLowerCase().max(254), password: z.string().min(1).max(200) });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(200), newPassword: password });

const id = (msg) => z.coerce.number({ invalid_type_error: msg }).int(msg).positive(msg);
const optionalText = (max) => z.union([z.literal(''), text(1, max)]).optional().transform((v) => v || undefined);

/** Quote input: ids only. There is deliberately no price field anywhere a customer can send one. */
export const quoteSchema = z.object({
  pickupLocationId: id('Choose a pickup area'),
  destinationLocationId: id('Choose a destination area'),
  parcelCategoryId: id('Choose a parcel type'),
});

export const bookingSchema = quoteSchema.extend({
  fullName: text(2, 80, 'Enter your name'),
  phone: phoneField,
  email: optionalEmail,
  pickupAddress: text(3, 200, 'Enter the pickup address or landmark'),
  destinationAddress: text(3, 200, 'Enter the delivery address or landmark'),
  recipientName: optionalText(80),
  recipientPhone: z.union([z.literal(''), phoneField]).optional().transform((v) => v || undefined),
  parcelDescription: text(3, 500, 'Describe what you are sending'),
  instructions: text(0, 500).optional().default(''),
  website: z.string().max(0).optional(), // honeypot: real people leave this empty
});

export const idParam = z.object({ id: z.coerce.number().int().positive() });
export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export const orderListQuery = pageQuery.extend({
  q: z.string().trim().max(80).optional(),
  status: z.enum(STATUSES).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export const statusChangeSchema = z.object({ status: z.enum(STATUSES), note: text(0, 300).optional().default(''), location: text(0, 120).optional().default('') });
// Shipment details shown on the public tracking page. null clears a value.
export const shipmentSchema = z.object({
  weightKg: z.union([z.coerce.number().positive('Weight must be more than 0').max(100000), z.null()]).optional(),
  estimatedDeliveryAt: z.union([z.string().datetime({ offset: true, message: 'Enter a valid date and time' }), z.null()]).optional(),
});
export const photoParams = z.object({ id: z.coerce.number().int().positive(), photoId: z.coerce.number().int().positive() });

export const createStaffSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
  fullName: text(2, 80, 'Enter a name'),
  phone: phoneField.optional(),
  role: z.enum(['super_admin', 'admin', 'dispatcher']),
  password,
});
export const updateStaffSchema = z.object({
  fullName: text(2, 80).optional(),
  phone: z.union([phoneField, z.null()]).optional(),
  role: z.enum(['super_admin', 'admin', 'dispatcher']).optional(),
  isActive: z.boolean().optional(),
});
export const resetPasswordSchema = z.object({ newPassword: password });
export const rolePermissionsSchema = z.object({ permissions: z.array(z.string().max(60)).max(60) });
export const auditQuery = pageQuery.extend({ action: z.string().max(60).optional(), entityType: z.string().max(40).optional() });

// ---- Phase 2: pricing admin ----
const SERVICE_AREA = text(2, 60, 'Enter the country or region, e.g. Nigeria');
export const locationCreateSchema = z.object({ name: text(2, 80, 'Enter the area name'), serviceArea: SERVICE_AREA, isActive: z.boolean().optional() });
export const locationUpdateSchema = z.object({ name: text(2, 80).optional(), serviceArea: SERVICE_AREA.optional(), isActive: z.boolean().optional() });
export const categoryCreateSchema = z.object({
  name: text(2, 60, 'Enter a category name'), description: text(0, 300).optional().default(''),
  sortOrder: z.coerce.number().int().min(0).max(1000).optional().default(0), isActive: z.boolean().optional(),
});
export const categoryUpdateSchema = z.object({
  name: text(2, 60).optional(), description: text(0, 300).optional(), sortOrder: z.coerce.number().int().min(0).max(1000).optional(), isActive: z.boolean().optional(),
});
export const routeCreateSchema = z.object({ originLocationId: id('Choose the pickup location'), destinationLocationId: id('Choose the destination'), isActive: z.boolean().optional() });
export const routeUpdateSchema = z.object({ isActive: z.boolean() });
export const routeListQuery = pageQuery.extend({ originId: z.coerce.number().int().positive().optional(), destinationId: z.coerce.number().int().positive().optional() });
export const routeCategoryParams = z.object({ id: z.coerce.number().int().positive(), categoryId: z.coerce.number().int().positive() });
export const priceSchema = z.object({
  priceKobo: z.number({ invalid_type_error: 'Enter a price' }).int('Price must be a whole number of kobo').positive('Price must be more than zero').max(1_000_000_000, 'That price looks too high'),
  isActive: z.boolean().optional().default(true),
});

// ---- Phase 2: order actions ----
export const approveSchema = z.object({ note: text(0, 300).optional().default('') });
export const reasonSchema = z.object({ reason: text(3, 300, 'Give a reason (at least 3 characters)') });
export const assignSchema = z.object({ riderId: id('Choose a rider'), note: text(0, 300).optional().default('') });
export const dispatchQuery = pageQuery.extend({ unassignedOnly: z.enum(['true', 'false']).optional().transform((v) => v === 'true') });

// ---- Phase 2: riders and customers ----
export const riderCreateSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
  fullName: text(2, 80, 'Enter a name'),
  phone: phoneField,
  password,
  vehicleType: text(0, 40).optional(), plateNumber: text(0, 20).optional(), notes: text(0, 300).optional(),
});
export const riderUpdateSchema = z.object({
  fullName: text(2, 80).optional(), phone: phoneField.optional(), isActive: z.boolean().optional(),
  vehicleType: text(0, 40).optional(), plateNumber: text(0, 20).optional(), notes: text(0, 300).optional(),
});
export const riderListQuery = pageQuery.extend({ q: z.string().trim().max(80).optional(), active: z.enum(['true', 'false']).optional().transform((v) => (v === undefined ? undefined : v === 'true')) });
export const searchQuery = pageQuery.extend({ q: z.string().trim().max(80).optional() });
export const paymentListQuery = searchQuery.extend({ status: z.enum(['initialized', 'success', 'failed', 'abandoned', 'problems', 'needs_refund']).optional() });

// ---- Phase 3: payments, rider app, notifications ----
const trackingNumber = z.string().trim().toUpperCase().regex(/^BC-[A-Z0-9]{3,12}$/, 'Enter a valid tracking number');
export const paymentInitSchema = z.object({ trackingNumber, email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254) });
export const referenceParam = z.object({ reference: z.string().regex(/^[A-Za-z0-9.=-]{6,100}$/, 'Invalid payment reference') });
export const manualPaymentSchema = z.object({
  method: z.enum(['bank_transfer', 'cash'], { errorMap: () => ({ message: 'Choose bank transfer or cash' }) }),
  reference: text(1, 80).optional(),
  note: text(3, 300, 'Add a note (who received it and when)'),
});
export const riderStatusSchema = z.object({
  status: z.enum(['picked_up', 'in_transit', 'arrived_at_destination', 'out_for_delivery', 'delivered', 'delivery_failed']),
  note: text(0, 300).optional().default(''),
  location: text(0, 120).optional().default(''),
  confirmDelivered: z.boolean().optional(),
});
export const deliveriesQuery = pageQuery.extend({ scope: z.enum(['active', 'history']).default('active') });
export const notificationQuery = searchQuery.extend({ status: z.enum(['queued', 'sent', 'failed', 'skipped']).optional() });

// ---------- Website contact form ----------
const opt = (max) => z.string().trim().max(max).optional().default('');
export const enquirySchema = z.object({
  kind: z.enum(['quote', 'question', 'shipment']).default('quote'),
  fullName: text(2, 100, 'Enter your name'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(160),
  phone: opt(30),
  from: opt(120), to: opt(120), cargo: opt(200), trackingRef: opt(40),
  message: text(5, 3000, 'Tell us a little more (at least 5 characters)'),
  website: z.string().max(0).optional(), // honeypot: real people leave this empty
});
export const enquiryListQuery = pageQuery.extend({ status: z.enum(['new', 'replied', 'closed']).optional() });
export const enquiryUpdateSchema = z.object({ status: z.enum(['new', 'replied', 'closed']).optional(), staffNote: z.string().trim().max(1000).optional() });
