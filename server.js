import { config } from './src/config.js';
import { createServer } from './src/app.js';

const app = await createServer(config, { dataDir: './data/pg' });
app.server.listen(config.port, () => {
  console.log(`Krikbuzz Live on http://localhost:${config.port}  (AI: ${config.providers.length ? 'on' : 'off, using fallbacks'})`);
  if (config.runSimulator) app.game.start();
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => app.close().finally(() => process.exit(0)));
