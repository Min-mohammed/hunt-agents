import { app } from '@azure/functions';
import { mail } from './mail.js';
import { BYTES, save } from './save.js';

app.http('feedback', {
  methods: ['POST'], authLevel: 'anonymous', route: 'feedback',
  handler: async (request, context) => {
    if (!(Number(request.headers.get('content-length') ?? NaN) <= BYTES)) return { status: 413 };
    let status = 503;
    try {
      status = await save({ origin: request.headers.get('origin'), type: request.headers.get('content-type'), body: await request.text() }, process.env);
    } catch (e) {
      context.error(e.message); // what went wrong, without the message itself
    }
    return { status, headers: { 'Cache-Control': 'no-store' } };
  },
});

// once an hour, a few minutes past, what is new goes to the owner by mail
app.timer('mail', {
  schedule: '0 7 * * * *',
  handler: async (_, context) => {
    try { await mail(process.env); } catch (e) { context.error(e.message); }
  },
});
