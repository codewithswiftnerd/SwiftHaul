import express, { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { authenticate, requirePermission, requireAnyPermission } from '../middleware/auth.js';
import { limit } from '../middleware/security.js';
import * as S from '../schemas.js';
import * as auth from '../controllers/authController.js';
import * as pub from '../controllers/publicController.js';
import * as admin from '../controllers/adminController.js';
import * as ops from '../controllers/opsController.js';
import * as pay from '../controllers/paymentController.js';
import * as riderApp from '../controllers/riderController.js';
import * as media from '../controllers/mediaController.js';
import * as shipment from '../controllers/shipmentController.js';
import * as enquiry from '../controllers/enquiryController.js';

const r = Router();
const MIN = 60 * 1000;

// GET /api/health lives in app.js (it checks the database and is exempt from the API's other middleware).

// ---- Public ----
r.get('/settings/public', pub.settings);
r.get('/track/:code', limit(MIN, 30), pub.track);
r.post('/orders', limit(60 * MIN, 20), validate(S.bookingSchema), pub.book);
r.get('/pricing/options', limit(MIN, 60), pub.options);
r.get('/media/:id', limit(MIN, 300), validate(S.idParam, 'params'), media.serve);
r.post('/enquiries', limit(60 * MIN, 10), validate(S.enquirySchema), enquiry.create);
r.post('/pricing/quote', limit(MIN, 30), validate(S.quoteSchema), pub.getQuote);
r.post('/payments/init', limit(15 * MIN, 15), validate(S.paymentInitSchema), pay.init);
r.get('/payments/verify/:reference', limit(MIN, 30), validate(S.referenceParam, 'params'), pay.verify);
// The Paystack webhook is mounted in app.js BEFORE the JSON parser, because the signature covers the raw bytes.

// ---- Auth ----
r.post('/auth/login', limit(15 * MIN, 20), validate(S.loginSchema), auth.login);
r.post('/auth/logout', auth.logout);
r.get('/auth/me', authenticate, auth.me);
r.post('/auth/change-password', authenticate, limit(15 * MIN, 10), validate(S.changePasswordSchema), auth.changePassword);

// ---- Staff area: every route below checks the signed-in user's permissions itself ----
const a = Router();
a.use(authenticate);
a.get('/dashboard/stats', requirePermission('reports.view'), admin.stats);

a.get('/orders', requireAnyPermission('orders.view', 'orders.view_approved'), validate(S.orderListQuery, 'query'), admin.listOrders);
a.get('/orders/:id', requireAnyPermission('orders.view', 'orders.view_approved'), validate(S.idParam, 'params'), admin.getOrder);
a.post('/orders/:id/status', requireAnyPermission('orders.update_status', 'orders.manage'), validate(S.idParam, 'params'), validate(S.statusChangeSchema), admin.changeOrderStatus);

const id = validate(S.idParam, 'params');
const manage = requirePermission('orders.manage');
a.post('/orders/:id/approve', manage, id, validate(S.approveSchema), ops.approve);
a.post('/orders/:id/reject', manage, id, validate(S.reasonSchema), ops.reject);
a.post('/orders/:id/cancel', manage, id, validate(S.reasonSchema), ops.cancel);
a.post('/orders/:id/assign', requirePermission('orders.assign'), id, validate(S.assignSchema), ops.assign);
// Shipment details and parcel photos (shown on the public tracking page).
const shipEdit = requireAnyPermission('orders.update_status', 'orders.manage');
a.patch('/orders/:id/shipment', shipEdit, id, validate(S.shipmentSchema), shipment.update);
a.post('/orders/:id/photos', shipEdit, id, limit(15 * MIN, 60), express.raw({ type: () => true, limit: '3mb' }), shipment.addPhoto);
a.delete('/orders/:id/photos/:photoId', shipEdit, validate(S.photoParams, 'params'), shipment.removePhoto);
a.get('/dispatch', requirePermission('orders.assign'), validate(S.dispatchQuery, 'query'), ops.dispatch);

// Pricing: reading needs pricing.view, every change needs pricing.manage (and is audit-logged).
const pv = requirePermission('pricing.view'); const pm = requirePermission('pricing.manage');
a.get('/pricing/locations', pv, ops.listLocations);
a.post('/pricing/locations', pm, validate(S.locationCreateSchema), ops.createLocation);
a.patch('/pricing/locations/:id', pm, id, validate(S.locationUpdateSchema), ops.updateLocation);
a.get('/pricing/categories', pv, ops.listCategories);
a.post('/pricing/categories', pm, validate(S.categoryCreateSchema), ops.createCategory);
a.patch('/pricing/categories/:id', pm, id, validate(S.categoryUpdateSchema), ops.updateCategory);
a.get('/pricing/routes', pv, validate(S.routeListQuery, 'query'), ops.listRoutes);
a.post('/pricing/routes', pm, validate(S.routeCreateSchema), ops.createRoute);
a.patch('/pricing/routes/:id', pm, id, validate(S.routeUpdateSchema), ops.updateRoute);
a.put('/pricing/routes/:id/prices/:categoryId', pm, validate(S.routeCategoryParams, 'params'), validate(S.priceSchema), ops.setPrice);

// Riders
a.get('/riders', requirePermission('riders.view'), validate(S.riderListQuery, 'query'), ops.listRiders);
a.get('/riders/assignable', requirePermission('orders.assign'), ops.assignableRiders);
a.get('/riders/:id', requirePermission('riders.view'), id, validate(S.pageQuery, 'query'), ops.getRider);
a.post('/riders', requirePermission('riders.manage'), validate(S.riderCreateSchema), ops.createRider);
a.patch('/riders/:id', requirePermission('riders.manage'), id, validate(S.riderUpdateSchema), ops.updateRider);
a.post('/riders/:id/reset-password', requirePermission('riders.manage'), id, validate(S.resetPasswordSchema), ops.resetRiderPassword);

// Customers and payments
a.get('/enquiries', requirePermission('enquiries.manage'), validate(S.enquiryListQuery, 'query'), enquiry.list);
a.patch('/enquiries/:id', requirePermission('enquiries.manage'), validate(S.idParam, 'params'), validate(S.enquiryUpdateSchema), enquiry.update);
a.get('/customers', requirePermission('customers.view'), validate(S.searchQuery, 'query'), ops.listCustomers);
a.get('/customers/:id', requirePermission('customers.view'), id, validate(S.pageQuery, 'query'), ops.getCustomer);
a.get('/payments', requirePermission('payments.view'), validate(S.paymentListQuery, 'query'), ops.listPayments);
a.get('/payments/config', requirePermission('payments.view'), pay.config);
a.post('/payments/:id/mark-refunded', requirePermission('payments.manage'), id, pay.paymentRefunded);
a.post('/orders/:id/manual-payment', requirePermission('payments.manage'), id, validate(S.manualPaymentSchema), pay.manual);
a.post('/orders/:id/mark-refunded', requirePermission('payments.manage'), id, pay.orderRefunded);
a.get('/notifications', requirePermission('notifications.view'), validate(S.notificationQuery, 'query'), riderApp.notifications);

a.get('/users', requirePermission('users.manage'), admin.listStaff);
a.post('/users', requirePermission('users.manage'), validate(S.createStaffSchema), admin.createStaff);
a.patch('/users/:id', requirePermission('users.manage'), validate(S.idParam, 'params'), validate(S.updateStaffSchema), admin.updateStaff);
a.post('/users/:id/reset-password', requirePermission('users.manage'), validate(S.idParam, 'params'), validate(S.resetPasswordSchema), admin.resetStaffPassword);

a.get('/roles', requirePermission('roles.manage'), admin.listRoles);
a.put('/roles/:id/permissions', requirePermission('roles.manage'), validate(S.idParam, 'params'), validate(S.rolePermissionsSchema), admin.setRolePermissions);

a.get('/settings', requirePermission('settings.manage'), admin.getSettings);
a.put('/settings/:key', requirePermission('settings.manage'), admin.putSetting);
// Image upload: the raw file is the body (3 MB max); its type is checked from its bytes, not the header.
a.post('/media', requirePermission('settings.manage'), limit(15 * MIN, 60), express.raw({ type: () => true, limit: '3mb' }), media.upload);

a.get('/audit-logs', requirePermission('audit.view'), validate(S.auditQuery, 'query'), admin.audit);
r.use('/admin', a);

// ---- Rider app: only the rider's own current deliveries (enforced in riderAppService) ----
const rd = Router();
rd.use(authenticate, requirePermission('deliveries.own'));
rd.get('/dashboard', riderApp.dashboard);
rd.get('/profile', riderApp.profile);
rd.get('/deliveries', validate(S.deliveriesQuery, 'query'), riderApp.list);
rd.get('/deliveries/:id', validate(S.idParam, 'params'), riderApp.get);
rd.post('/deliveries/:id/status', limit(MIN, 60), validate(S.idParam, 'params'), validate(S.riderStatusSchema), riderApp.update);
r.use('/rider', rd);

export default r;
