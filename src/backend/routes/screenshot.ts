// GET /api/screenshot — take screenshot of Mol* viewport

import { Router } from 'express';

export function screenshotRouter() {
  const router = Router();

  router.get('/', async (_req, res) => {
    try {
      const resp = await fetch('http://localhost:5173/api/screenshot');
      const data = await resp.json();
      res.json(data);
    } catch (e) {
      res.status(500).json({ error: (e as Error).message });
    }
  });

  return router;
}
