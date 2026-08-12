/**
 * Integration tests for the /tasks routes (src/routes/tasks.js + app.js).
 *
 * These drive the real Express app through Supertest, so they cover routing,
 * middleware, status codes and JSON serialisation — the things unit tests on
 * the service can't see.
 */

const request = require('supertest');
const app = require('../../src/app');
const taskService = require('../../src/services/taskService');

const createTask = (body = {}) =>
  request(app).post('/tasks').send({ title: 'Task', ...body });

beforeEach(() => {
  taskService._reset();
});

describe('GET /tasks', () => {
  it('returns an empty array when there are no tasks', async () => {
    const res = await request(app).get('/tasks');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('returns every task', async () => {
    await createTask({ title: 'A' });
    await createTask({ title: 'B' });

    const res = await request(app).get('/tasks');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body.map((t) => t.title).sort()).toEqual(['A', 'B']);
  });
});

describe('GET /tasks?status=', () => {
  beforeEach(async () => {
    await createTask({ title: 'A', status: 'todo' });
    await createTask({ title: 'B', status: 'in_progress' });
    await createTask({ title: 'C', status: 'done' });
  });

  it('filters by an exact status', async () => {
    const res = await request(app).get('/tasks?status=todo');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].title).toBe('A');
  });

  // BUG #1 — see BUGS.md. Substring matching made these return rows.
  it('does not substring-match a partial status', async () => {
    const res = await request(app).get('/tasks?status=do');
    expect(res.status).toBe(400);
  });

  // BUG #5 — an unknown status used to return 200 with [], which is
  // indistinguishable from "no matches" and hides client typos.
  it('rejects a status outside the allowed set', async () => {
    const res = await request(app).get('/tasks?status=pending');

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/status must be one of/);
  });

  it('rejects a repeated status param (parsed as an array)', async () => {
    const res = await request(app).get('/tasks?status=todo&status=done');
    expect(res.status).toBe(400);
  });
});

describe('GET /tasks?page=&limit=', () => {
  beforeEach(async () => {
    for (let i = 1; i <= 25; i++) await createTask({ title: `Task ${i}` });
  });

  // BUG #2 — page 1 used to skip the first `limit` records.
  it('page 1 returns the first slice', async () => {
    const res = await request(app).get('/tasks?page=1&limit=10');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(10);
    expect(res.body[0].title).toBe('Task 1');
  });

  it('page 2 returns the second slice', async () => {
    const res = await request(app).get('/tasks?page=2&limit=10');
    expect(res.body[0].title).toBe('Task 11');
  });

  it('defaults to page 1 with a limit of 10 when only one param is given', async () => {
    const res = await request(app).get('/tasks?limit=10');

    expect(res.body).toHaveLength(10);
    expect(res.body[0].title).toBe('Task 1');
  });

  it('returns an empty array beyond the last page', async () => {
    const res = await request(app).get('/tasks?page=50&limit=10');
    expect(res.body).toEqual([]);
  });

  // Edge case: hostile / nonsense paging input must not leak data or throw.
  it('clamps a negative page to the first page', async () => {
    const res = await request(app).get('/tasks?page=-1&limit=10');

    expect(res.status).toBe(200);
    expect(res.body[0].title).toBe('Task 1');
  });

  it('clamps a negative limit to a sane default', async () => {
    const res = await request(app).get('/tasks?page=1&limit=-5');

    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body[0].title).toBe('Task 1');
  });

  it('falls back to defaults for non-numeric paging params', async () => {
    const res = await request(app).get('/tasks?page=abc&limit=xyz');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(10);
    expect(res.body[0].title).toBe('Task 1');
  });

  it('caps an absurdly large limit instead of dumping the table', async () => {
    const res = await request(app).get('/tasks?page=1&limit=999999');

    expect(res.status).toBe(200);
    expect(res.body.length).toBeLessThanOrEqual(100);
  });
});

describe('POST /tasks', () => {
  it('creates a task and returns 201 with the full object', async () => {
    const res = await createTask({ title: 'Write tests', priority: 'high' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      title: 'Write tests',
      priority: 'high',
      status: 'todo',
      description: '',
      dueDate: null,
      completedAt: null,
      assignee: null,
    });
    expect(res.body.id).toEqual(expect.any(String));
  });

  it('makes the created task retrievable', async () => {
    await createTask({ title: 'Persisted' });
    const res = await request(app).get('/tasks');
    expect(res.body[0].title).toBe('Persisted');
  });

  it('rejects a body with no title', async () => {
    const res = await request(app).post('/tasks').send({ priority: 'high' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/title is required/);
  });

  it('rejects a whitespace-only title', async () => {
    const res = await request(app).post('/tasks').send({ title: '   ' });
    expect(res.status).toBe(400);
  });

  it('rejects an invalid status', async () => {
    const res = await createTask({ status: 'pending' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/status must be one of/);
  });

  it('rejects an invalid priority', async () => {
    const res = await createTask({ priority: 'urgent' });
    expect(res.status).toBe(400);
  });

  it('rejects an invalid dueDate', async () => {
    const res = await createTask({ dueDate: 'tomorrow-ish' });
    expect(res.status).toBe(400);
  });

  it('does not persist anything when validation fails', async () => {
    await request(app).post('/tasks').send({});
    expect(taskService.getAll()).toHaveLength(0);
  });

  /**
   * BUG #7 — the error handler in app.js ignored `err.status`, so the 400
   * that express.json() raises for unparseable bodies was reported as a 500.
   * A malformed request body is the client's fault, not the server's.
   */
  it('returns 400 (not 500) for a malformed JSON body', async () => {
    const res = await request(app)
      .post('/tasks')
      .set('Content-Type', 'application/json')
      .send('{"title": "broken"'); // deliberately unterminated

    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });
});

describe('PUT /tasks/:id', () => {
  it('updates the supplied fields and returns the task', async () => {
    const { body: task } = await createTask({ title: 'Before' });

    const res = await request(app)
      .put(`/tasks/${task.id}`)
      .send({ title: 'After', status: 'in_progress' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: 'After', status: 'in_progress' });
    expect(res.body.id).toBe(task.id);
  });

  it('leaves fields that were not supplied untouched', async () => {
    const { body: task } = await createTask({
      title: 'X',
      description: 'keep me',
      priority: 'high',
    });

    const res = await request(app).put(`/tasks/${task.id}`).send({ title: 'Y' });

    expect(res.body.description).toBe('keep me');
    expect(res.body.priority).toBe('high');
  });

  it('returns 404 for an unknown id', async () => {
    const res = await request(app).put('/tasks/does-not-exist').send({ title: 'x' });

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Task not found');
  });

  it('validates before it looks the task up', async () => {
    const res = await request(app).put('/tasks/anything').send({ title: '' });
    expect(res.status).toBe(400);
  });

  // BUG #3 — client-supplied `id` used to overwrite the stored one.
  it('ignores a client attempt to change the id', async () => {
    const { body: task } = await createTask();

    const res = await request(app)
      .put(`/tasks/${task.id}`)
      .send({ id: 'hijacked', title: 'x' });

    expect(res.body.id).toBe(task.id);

    const still = await request(app).get('/tasks');
    expect(still.body[0].id).toBe(task.id);
  });

  it('ignores a client attempt to change createdAt', async () => {
    const { body: task } = await createTask();

    const res = await request(app)
      .put(`/tasks/${task.id}`)
      .send({ createdAt: '1999-01-01T00:00:00.000Z' });

    expect(res.body.createdAt).toBe(task.createdAt);
  });
});

describe('DELETE /tasks/:id', () => {
  it('deletes the task and returns 204 with no body', async () => {
    const { body: task } = await createTask();

    const res = await request(app).delete(`/tasks/${task.id}`);

    expect(res.status).toBe(204);
    expect(res.body).toEqual({});
    expect(taskService.getAll()).toHaveLength(0);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await request(app).delete('/tasks/missing');

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Task not found');
  });

  // Edge case: DELETE is idempotent in effect but the second call has
  // nothing to delete, so 404 is the honest answer.
  it('returns 404 on a repeated delete', async () => {
    const { body: task } = await createTask();

    await request(app).delete(`/tasks/${task.id}`);
    const res = await request(app).delete(`/tasks/${task.id}`);

    expect(res.status).toBe(404);
  });
});

describe('PATCH /tasks/:id/complete', () => {
  it('marks the task done and stamps completedAt', async () => {
    const { body: task } = await createTask({ status: 'todo' });

    const res = await request(app).patch(`/tasks/${task.id}/complete`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('done');
    expect(Date.parse(res.body.completedAt)).not.toBeNaN();
  });

  it('returns 404 for an unknown id', async () => {
    const res = await request(app).patch('/tasks/missing/complete');

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Task not found');
  });

  // BUG #4 — completing a task used to reset its priority to 'medium'.
  it('does not change the task priority', async () => {
    const { body: task } = await createTask({ priority: 'high' });

    const res = await request(app).patch(`/tasks/${task.id}/complete`);

    expect(res.body.priority).toBe('high');
  });

  it('is safe to call twice', async () => {
    const { body: task } = await createTask();

    await request(app).patch(`/tasks/${task.id}/complete`);
    const res = await request(app).patch(`/tasks/${task.id}/complete`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('done');
  });
});

describe('GET /tasks/stats', () => {
  it('returns zeroes for an empty store', async () => {
    const res = await request(app).get('/tasks/stats');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ todo: 0, in_progress: 0, done: 0, overdue: 0 });
  });

  it('counts tasks by status', async () => {
    await createTask({ status: 'todo' });
    await createTask({ status: 'todo' });
    await createTask({ status: 'in_progress' });

    const res = await request(app).get('/tasks/stats');

    expect(res.body).toMatchObject({ todo: 2, in_progress: 1, done: 0 });
  });

  it('counts overdue tasks', async () => {
    await createTask({ dueDate: '2020-01-01T00:00:00.000Z' });
    await createTask({ dueDate: '2099-01-01T00:00:00.000Z' });

    const res = await request(app).get('/tasks/stats');

    expect(res.body.overdue).toBe(1);
  });

  /**
   * Route-ordering regression guard: `/stats` is declared before any
   * `/:id`-style route. If someone later adds `GET /tasks/:id` above it,
   * "stats" would be swallowed as an id and this test fails loudly.
   */
  it('is not shadowed by a parameterised route', async () => {
    const res = await request(app).get('/tasks/stats');

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('overdue');
  });

  it('reflects a completion immediately', async () => {
    const { body: task } = await createTask({ status: 'todo' });
    await request(app).patch(`/tasks/${task.id}/complete`);

    const res = await request(app).get('/tasks/stats');

    expect(res.body).toMatchObject({ todo: 0, done: 1 });
  });
});

describe('unknown routes', () => {
  it('returns a JSON 404 rather than an HTML error page', async () => {
    const res = await request(app).get('/not-a-route');

    expect(res.status).toBe(404);
    expect(res.body.error).toBeDefined();
  });
});
