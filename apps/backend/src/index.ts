import { Hono } from 'hono';

const app = new Hono();

//c는 컨텍스트객체 요청 정보에 접근하거나 응답을 생성할떄 생성
app.get('/', (c) => {
  return c.text('Hello Miru!');
});

app.get('health', (c) => {
  return c.json({
    status: 'ok',
    service: 'miru-api',
  });
});

const api = new Hono().basePath('/api/v2');

api.get('/health', (c) => {
  return c.json({
    status: 'ok',
    service: 'miru-api',
  });
});

app.route('/', api);

export default app;
