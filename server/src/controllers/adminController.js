import { ah } from '../utils/errors.js';
import * as users from '../services/userService.js';
import * as roles from '../services/roleService.js';
import * as settings from '../services/settingsService.js';
import * as orders from '../services/orderService.js';
import { listAudit } from '../services/auditService.js';
import { dashboardStats } from '../services/statsService.js';

const actor = (req) => ({ id: req.user.id, ip: req.ip });

export const stats = ah(async (_req, res) => res.json(await dashboardStats()));

export const listStaff = ah(async (_req, res) => res.json({ users: await users.listStaff() }));
export const createStaff = ah(async (req, res) => res.status(201).json({ user: await users.createStaff(req.body, actor(req)) }));
export const updateStaff = ah(async (req, res) => res.json({ user: await users.updateStaff(req.params.id, req.body, actor(req)) }));
export const resetStaffPassword = ah(async (req, res) => {
  await users.resetStaffPassword(req.params.id, req.body.newPassword, actor(req));
  res.json({ ok: true });
});

export const listRoles = ah(async (_req, res) => res.json({ roles: await roles.listRoles(), permissions: await roles.listPermissions() }));
export const setRolePermissions = ah(async (req, res) => {
  await roles.setRolePermissions(req.params.id, req.body.permissions, actor(req));
  res.json({ roles: await roles.listRoles() });
});

export const getSettings = ah(async (_req, res) => res.json(await settings.getAllSettings()));
export const putSetting = ah(async (req, res) => res.json({ value: await settings.updateSetting(req.params.key, req.body, actor(req)) }));

export const audit = ah(async (req, res) => res.json(await listAudit(req.query)));

export const listOrders = ah(async (req, res) => res.json(await orders.listOrders(req.user, req.query)));
export const getOrder = ah(async (req, res) => res.json({ order: await orders.getOrder(req.user, req.params.id) }));
export const changeOrderStatus = ah(async (req, res) => {
  await orders.updateOrderStatus(req.user, req.params.id, req.body, req.ip);
  res.json({ order: await orders.getOrder(req.user, req.params.id) });
});
