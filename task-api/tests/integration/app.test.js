/**
 * Integration tests for the app shell itself (src/app.js): the root handler,
 * the JSON 404, and the error middleware's two branches.
 *
 * These are easy to forget because no route file owns them, yet they define
 * what every client sees when something goes wrong.
 */

const request = require('supertest');
const app = require('../../src/app');
const taskService = require('../../src/services/taskService');

afterEach(() => {
  jest.restoreAllMocks();
});

describe('GET /', () => {
  it('returns a service descriptor rather than a 404', async () => {
    const res = await request(app).get('/');

    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Task Manager API');
    expect(Array.isArray(res.body.endpoints)).toBe(true);
  });

  it('advertises the assign endpoint', async () => {
    const res = await request(app).get('/');

    expect(res.body.endpoints.join('\n')).toMatch(/PATCH\s+\/tasks\/:id\/assign/);
  });
});

describe('404 handling', () => {
  it('returns JSON, not an HTML error page', async () => {
    const res = await request(app).get('/nope');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.body).toEqual({ error: 'Not found' });
  });

  it('applies to unmatched methods on a known path too', async () => {
    const res = await request(app).post('/tasks/some-id/complete');

    expect(res.status).toBe(404);
    expect(res.body.error).toBeDefined();
  });
});

describe('error handling', () => {
  /**
   * BUG #7 — the handler used to force every error to 500. Errors raised by
   * express.json() already carry `err.status = 400`, so a malformed body was
   * reported as a server fault.
   */
  it('passes a client error through with its own status', async () => {
    const res = await request(app)
      .post('/tasks')
      .set('Content-Type', 'application/json')
      .send('{"title":');

    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });

  it('still returns a generic 500 for a genuine server fault', async () => {
    // Silence the expected stack trace so the test output stays readable.
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(taskService, 'getStats').mockImplementation(() => {
      throw new Error('database exploded');
    });

    const res = await request(app).get('/tasks/stats');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error' });
  });

  it('does not leak internal error details to the client', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(taskService, 'getStats').mockImplementation(() => {
      throw new Error('connection string: postgres://user:hunter2@db');
    });

    const res = await request(app).get('/tasks/stats');

    expect(JSON.stringify(res.body)).not.toMatch(/hunter2/);
  });
});
