// Phase 2 staff endpoints: pricing, order actions, riders, customers, dispatch and payments. Business logic lives in services.
import { ah } from '../utils/errors.js';
import * as pricing from '../services/pricingService.js';
import * as orders from '../services/orderService.js';
import * as riders from '../services/riderService.js';
import * as customers from '../services/customerService.js';
import * as payments from '../services/paymentService.js';

const actor = (req) => ({ id: req.user.id, ip: req.ip });
const orderOut = async (req, res) => res.json({ order: await orders.getOrder(req.user, req.params.id) });

// Pricing
export const listLocations = ah(async (_req, res) => res.json({ locations: await pricing.listLocations() }));
export const createLocation = ah(async (req, res) => res.status(201).json({ location: await pricing.createLocation(req.body, actor(req)) }));
export const updateLocation = ah(async (req, res) => res.json({ location: await pricing.updateLocation(req.params.id, req.body, actor(req)) }));
export const listCategories = ah(async (_req, res) => res.json({ categories: await pricing.listCategories() }));
export const createCategory = ah(async (req, res) => res.status(201).json({ category: await pricing.createCategory(req.body, actor(req)) }));
export const updateCategory = ah(async (req, res) => res.json({ category: await pricing.updateCategory(req.params.id, req.body, actor(req)) }));
export const listRoutes = ah(async (req, res) => res.json(await pricing.listRoutes(req.query)));
export const createRoute = ah(async (req, res) => res.status(201).json({ route: await pricing.createRoute(req.body, actor(req)) }));
export const updateRoute = ah(async (req, res) => res.json({ route: await pricing.updateRoute(req.params.id, req.body, actor(req)) }));
export const setPrice = ah(async (req, res) => res.json({ route: await pricing.setPrice(req.params.id, req.params.categoryId, req.body, actor(req)) }));

// Order actions
export const approve = ah(async (req, res) => { await orders.approveOrder(req.user, req.params.id, req.body, req.ip); await orderOut(req, res); });
export const reject = ah(async (req, res) => { await orders.rejectOrder(req.user, req.params.id, req.body, req.ip); await orderOut(req, res); });
export const cancel = ah(async (req, res) => { await orders.cancelOrder(req.user, req.params.id, req.body, req.ip); await orderOut(req, res); });
export const assign = ah(async (req, res) => { await orders.assignRider(req.user, req.params.id, req.body, req.ip); await orderOut(req, res); });
export const dispatch = ah(async (req, res) => res.json({ ...(await orders.dispatchQueue(req.query)), riders: await riders.assignableRiders() }));

// Riders
export const listRiders = ah(async (req, res) => res.json(await riders.listRiders(req.query)));
export const assignableRiders = ah(async (_req, res) => res.json({ riders: await riders.assignableRiders() }));
export const getRider = ah(async (req, res) => res.json(await riders.getRider(req.params.id, req.query)));
export const createRider = ah(async (req, res) => res.status(201).json({ rider: await riders.createRider(req.body, actor(req)) }));
export const updateRider = ah(async (req, res) => res.json({ rider: await riders.updateRider(req.params.id, req.body, actor(req)) }));
export const resetRiderPassword = ah(async (req, res) => { await riders.resetRiderPassword(req.params.id, req.body.newPassword, actor(req)); res.json({ ok: true }); });

// Customers and payments
export const listCustomers = ah(async (req, res) => res.json(await customers.listCustomers(req.query)));
export const getCustomer = ah(async (req, res) => res.json(await customers.getCustomer(req.params.id, req.query)));
export const listPayments = ah(async (req, res) => res.json(await payments.listPayments(req.query)));
