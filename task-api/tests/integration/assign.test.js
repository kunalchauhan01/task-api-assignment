/**
 * Integration tests for PATCH /tasks/:id/assign  (Day 2, Part C).
 *
 * The brief left several questions deliberately open — empty strings, already
 * assigned tasks. Each decision is stated as a test here and justified in
 * NOTES.md, so the behaviour is pinned down rather than implied.
 */

const request = require('supertest');
const app = require('../../src/app');
const taskService = require('../../src/services/taskService');
const { MAX_ASSIGNEE_LENGTH } = require('../../src/utils/validators');

const createTask = (body = {}) =>
  request(app).post('/tasks').send({ title: 'Task', ...body });

const assign = (id, body) => request(app).patch(`/tasks/${id}/assign`).send(body);

beforeEach(() => {
  taskService._reset();
});

describe('happy path', () => {
  it('stores the assignee and returns the updated task', async () => {
    const { body: task } = await createTask({ title: 'Ship it' });

    const res = await assign(task.id, { assignee: 'Kunal Chauhan' });

    expect(res.status).toBe(200);
    expect(res.body.assignee).toBe('Kunal Chauhan');
    expect(res.body.id).toBe(task.id);
    expect(res.body.title).toBe('Ship it');
  });

  it('persists the assignment', async () => {
    const { body: task } = await createTask();
    await assign(task.id, { assignee: 'Ada' });

    const res = await request(app).get('/tasks');

    expect(res.body[0].assignee).toBe('Ada');
  });

  it('leaves every other field untouched', async () => {
    const { body: task } = await createTask({
      title: 'Keep me',
      description: 'and me',
      priority: 'high',
      status: 'in_progress',
    });

    const res = await assign(task.id, { assignee: 'Ada' });

    expect(res.body).toMatchObject({
      title: 'Keep me',
      description: 'and me',
      priority: 'high',
      status: 'in_progress',
      createdAt: task.createdAt,
    });
  });

  it('defaults new tasks to an unassigned state', async () => {
    const { body: task } = await createTask();
    expect(task.assignee).toBeNull();
  });
});

describe('normalisation', () => {
  // Decision: trim on write. Otherwise " Ada" and "Ada" become two distinct
  // assignees in the data and any future "group by assignee" report splits.
  it('trims surrounding whitespace', async () => {
    const { body: task } = await createTask();

    const res = await assign(task.id, { assignee: '   Ada Lovelace   ' });

    expect(res.body.assignee).toBe('Ada Lovelace');
  });

  it('preserves internal spacing', async () => {
    const { body: task } = await createTask();

    const res = await assign(task.id, { assignee: 'Ada  Lovelace' });

    expect(res.body.assignee).toBe('Ada  Lovelace');
  });
});

describe('reassignment', () => {
  /**
   * Decision: reassigning is allowed, not a 409 Conflict.
   *
   * People leave, work gets rebalanced, tickets get handed over — that is
   * ordinary, not exceptional. Rejecting it would force clients into an
   * unassign-then-assign dance for a routine operation, and PATCH is meant
   * to be idempotent in effect.
   */
  it('allows an already-assigned task to be reassigned', async () => {
    const { body: task } = await createTask();
    await assign(task.id, { assignee: 'Ada' });

    const res = await assign(task.id, { assignee: 'Grace' });

    expect(res.status).toBe(200);
    expect(res.body.assignee).toBe('Grace');
  });

  it('is idempotent when assigning the same person twice', async () => {
    const { body: task } = await createTask();

    await assign(task.id, { assignee: 'Ada' });
    const res = await assign(task.id, { assignee: 'Ada' });

    expect(res.status).toBe(200);
    expect(res.body.assignee).toBe('Ada');
  });
});

describe('unassigning', () => {
  // Decision: `null` clears the field. It is the only unambiguous "no one"
  // value — '' is rejected precisely so it cannot be overloaded to mean this.
  it('clears the assignee when given null', async () => {
    const { body: task } = await createTask();
    await assign(task.id, { assignee: 'Ada' });

    const res = await assign(task.id, { assignee: null });

    expect(res.status).toBe(200);
    expect(res.body.assignee).toBeNull();
  });

  it('is a no-op on an already-unassigned task', async () => {
    const { body: task } = await createTask();

    const res = await assign(task.id, { assignee: null });

    expect(res.status).toBe(200);
    expect(res.body.assignee).toBeNull();
  });
});

describe('validation', () => {
  /**
   * Decision: an empty string is a 400, not a silent unassign.
   *
   * Storing '' produces a task that reads as assigned in the JSON but names
   * nobody — the worst of both states, and invisible in a UI. Almost always
   * it means a form was submitted blank, which is a client-side mistake worth
   * surfacing.
   */
  it('rejects an empty assignee', async () => {
    const { body: task } = await createTask();

    const res = await assign(task.id, { assignee: '' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/non-empty/);
  });

  it('rejects a whitespace-only assignee', async () => {
    const { body: task } = await createTask();

    const res = await assign(task.id, { assignee: '     ' });

    expect(res.status).toBe(400);
  });

  it('rejects a missing assignee field', async () => {
    const { body: task } = await createTask();

    const res = await assign(task.id, {});

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/assignee is required/);
  });

  it.each([
    ['a number', 42],
    ['a boolean', true],
    ['an array', ['Ada']],
    ['an object', { name: 'Ada' }],
  ])('rejects %s as an assignee', async (_label, value) => {
    const { body: task } = await createTask();

    const res = await assign(task.id, { assignee: value });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/must be a string/);
  });

  // Decision: cap the length. An unbounded client string going straight into
  // storage is a soft DoS and will overflow any column this migrates to later.
  it(`rejects an assignee longer than ${MAX_ASSIGNEE_LENGTH} characters`, async () => {
    const { body: task } = await createTask();

    const res = await assign(task.id, {
      assignee: 'a'.repeat(MAX_ASSIGNEE_LENGTH + 1),
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/characters or fewer/);
  });

  it(`accepts an assignee of exactly ${MAX_ASSIGNEE_LENGTH} characters`, async () => {
    const { body: task } = await createTask();

    const res = await assign(task.id, {
      assignee: 'a'.repeat(MAX_ASSIGNEE_LENGTH),
    });

    expect(res.status).toBe(200);
  });

  it('measures length after trimming', async () => {
    const { body: task } = await createTask();

    const res = await assign(task.id, {
      assignee: `   ${'a'.repeat(MAX_ASSIGNEE_LENGTH)}   `,
    });

    expect(res.status).toBe(200);
  });
});

describe('missing tasks', () => {
  it('returns 404 for an unknown id', async () => {
    const res = await assign('does-not-exist', { assignee: 'Ada' });

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Task not found');
  });

  it('returns 404 after the task is deleted', async () => {
    const { body: task } = await createTask();
    await request(app).delete(`/tasks/${task.id}`);

    const res = await assign(task.id, { assignee: 'Ada' });

    expect(res.status).toBe(404);
  });

  /**
   * Decision: validate before looking the task up, mirroring PUT /tasks/:id.
   * A bad body is a 400 regardless of whether the id exists, so the status
   * code cannot be used to probe which task ids are real.
   */
  it('prefers 400 over 404 when the body is also invalid', async () => {
    const res = await assign('does-not-exist', { assignee: '' });

    expect(res.status).toBe(400);
  });
});

describe('interaction with other endpoints', () => {
  it('keeps the assignee through a subsequent update', async () => {
    const { body: task } = await createTask();
    await assign(task.id, { assignee: 'Ada' });

    const res = await request(app)
      .put(`/tasks/${task.id}`)
      .send({ title: 'Renamed' });

    expect(res.body.assignee).toBe('Ada');
  });

  it('keeps the assignee through completion', async () => {
    const { body: task } = await createTask();
    await assign(task.id, { assignee: 'Ada' });

    const res = await request(app).patch(`/tasks/${task.id}/complete`);

    expect(res.body.assignee).toBe('Ada');
    expect(res.body.status).toBe('done');
  });

  // Decision: completed tasks stay assignable. Reopening or handing over
  // finished work for review is legitimate, and blocking it buys nothing.
  it('allows a completed task to be reassigned', async () => {
    const { body: task } = await createTask();
    await request(app).patch(`/tasks/${task.id}/complete`);

    const res = await assign(task.id, { assignee: 'Grace' });

    expect(res.status).toBe(200);
    expect(res.body.assignee).toBe('Grace');
  });

  it('only touches the targeted task', async () => {
    const { body: a } = await createTask({ title: 'A' });
    const { body: b } = await createTask({ title: 'B' });

    await assign(a.id, { assignee: 'Ada' });

    expect(taskService.findById(b.id).assignee).toBeNull();
  });
});
