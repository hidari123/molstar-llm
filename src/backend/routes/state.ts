// GET /api/state — get current Mol* state

import { Router } from 'express';

export function stateRouter() {
  const router = Router();

  router.get('/', async (_req, res) => {
    try {
      const resp = await fetch('http://localhost:5173/api/state');
      const data = await resp.json();
      res.json(data);
    } catch (e) {
      res.status(500).json({ error: (e as Error).message });
    }
  });

  return router;
}
