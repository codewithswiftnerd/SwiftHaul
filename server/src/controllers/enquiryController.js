import { ah } from '../utils/errors.js';
import * as enq from '../services/enquiryService.js';

export const create = ah(async (req, res) => {
  const { website: _hp, ...input } = req.body; // honeypot already checked by the schema
  await enq.createEnquiry(input);
  res.status(201).json({ ok: true });
});
export const list = ah(async (req, res) => { res.json(await enq.listEnquiries(req.query)); });
export const update = ah(async (req, res) => {
  res.json({ enquiry: await enq.updateEnquiry(req.params.id, req.body, { id: req.user.id, ip: req.ip, name: req.user.fullName }) });
});
