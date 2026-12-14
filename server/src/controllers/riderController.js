import { ah } from '../utils/errors.js';
import * as rider from '../services/riderAppService.js';
import { listNotifications } from '../services/notificationService.js';

export const dashboard = ah(async (req, res) => res.json(await rider.dashboard(req.user)));
export const list = ah(async (req, res) => res.json(await rider.listDeliveries(req.user, req.query)));
export const get = ah(async (req, res) => res.json({ delivery: await rider.getDelivery(req.user, req.params.id) }));
export const update = ah(async (req, res) => res.json({ delivery: await rider.updateDelivery(req.user, req.params.id, req.body, req.ip) }));
export const profile = ah(async (req, res) => res.json({ profile: await rider.profile(req.user) }));
export const notifications = ah(async (req, res) => res.json(await listNotifications(req.query)));
