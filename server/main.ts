import { Runs } from './agents/runs.ts';
import { createApp } from './http/app.ts';
import { loadRules } from './rules.ts';
import { Store } from './store.ts';

const port = Number(process.env.PORT) || 4680;
const store = new Store();
const runs = new Runs();

// A background send that finished with a fork becomes a session worth following too.
runs.on('change', () => {
  for (const run of runs.list()) {
    const id = run.newSessionId;
    if (!id || run.status === 'running' || store.settings.sessions.includes(id) || store.settings.excluded.includes(id))
      continue;
    void store.update((s) => s.sessions.push(id));
  }
});

await loadRules();
await store.start();
const { server } = createApp(store, runs);
server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(error.code === 'EADDRINUSE' ? `A porta ${port} já está em uso. Use PORT=outra npm start.` : error);
  process.exit(1);
});
server.listen(port, '127.0.0.1', () => console.log(`Torre no ar: http://127.0.0.1:${port}`));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    runs.stop();
    store.stop();
    process.exit(0);
  });
}
