import { createGameServer } from './server.js';

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? '0.0.0.0';

const server = createGameServer();
const actual = await server.listen(port, host);
console.log(`Property Deal server listening on http://localhost:${actual}`);
console.log(`Debug client: http://localhost:${actual}/debug`);

const shutdown = () => {
  console.log('Shutting down...');
  void server.close().then(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
