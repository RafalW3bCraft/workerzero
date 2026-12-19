import express from 'express';
import path from 'node:path';

export function serveConsole(app: express.Express, directory = path.resolve('dist')) {
  app.use('/assets', express.static(path.join(directory, 'assets'), { index: false }));
  app.get(['/', '/dashboard'], (_req, res) => res.sendFile(path.join(directory, 'index.html')));
}
