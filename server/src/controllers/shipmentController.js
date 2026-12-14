import { ah } from '../utils/errors.js';
import * as shipment from '../services/shipmentService.js';
import * as orders from '../services/orderService.js';

const actor = (req) => ({ id: req.user.id, ip: req.ip });

export const update = ah(async (req, res) => {
  await shipment.updateShipment(req.params.id, req.body, actor(req));
  res.json({ order: await orders.getOrder(req.user, req.params.id) });
});

// The raw image is the body; the caption comes in the query string (?caption=…).
export const addPhoto = ah(async (req, res) => {
  res.status(201).json({ photos: await shipment.addPhoto(req.params.id, req.body, req.query.caption, actor(req)) });
});

export const removePhoto = ah(async (req, res) => {
  res.json({ photos: await shipment.removePhoto(req.params.id, req.params.photoId, actor(req)) });
});
