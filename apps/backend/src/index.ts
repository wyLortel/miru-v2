import { Hono } from 'hono';

const app = new Hono();

app.get('/', (c) => {
  return c.text('Hello Miru!');
});

app.get('health', (c) => {
  return c.json({
    status: 'ok',
    service: 'miru-api',
  });
});

export default app;
