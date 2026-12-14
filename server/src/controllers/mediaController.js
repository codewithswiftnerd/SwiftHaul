import { ah } from '../utils/errors.js';
import { saveImage, getImage } from '../services/mediaService.js';

export const upload = ah(async (req, res) => {
  res.status(201).json(await saveImage(req.body, { id: req.user.id, ip: req.ip }));
});

export const serve = ah(async (req, res) => {
  const img = await getImage(req.params.id);
  res.set({ 'Content-Type': img.mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Disposition': 'inline' });
  res.send(img.bytes);
});
