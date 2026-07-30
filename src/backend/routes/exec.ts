// POST /api/exec — execute spec on Mol* frontend

import { Router } from 'express';

export function execRouter() {
  const router = Router();

  router.post('/', async (req, res) => {
    const { spec } = req.body;
    if (!spec) {
      res.status(400).json({ error: 'spec is required' });
      return;
    }

    try {
      // Forward to frontend Mol* controller
      const resp = await fetch('http://localhost:5173/api/exec', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spec }),
      });
      const data = await resp.json();
      res.json(data);
    } catch (e) {
      res.status(500).json({ error: (e as Error).message });
    }
  });

  return router;
}
