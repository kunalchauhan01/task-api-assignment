/**
 * Unit tests for src/services/taskService.js
 *
 * The service owns the in-memory store, so every test starts from a clean
 * slate via the exported `_reset()` hook. Tests here call the service
 * directly (no HTTP) so failures point straight at the business logic.
 */

const taskService = require('../../src/services/taskService');

// Small helper so tests read as intent, not setup noise.
const seed = (overrides = {}) =>
  taskService.create({ title: 'Task', ...overrides });

beforeEach(() => {
  taskService._reset();
});

describe('create', () => {
  it('returns a task with all schema fields populated', () => {
    const task = taskService.create({ title: 'Write tests' });

    expect(task).toMatchObject({
      title: 'Write tests',
      description: '',
      status: 'todo',
      priority: 'medium',
      dueDate: null,
      completedAt: null,
    });
    expect(task.id).toEqual(expect.any(String));
    expect(Date.parse(task.createdAt)).not.toBeNaN();
  });

  it('honours explicitly supplied fields over the defaults', () => {
    const task = taskService.create({
      title: 'Ship it',
      description: 'to prod',
      status: 'in_progress',
      priority: 'high',
      dueDate: '2026-12-25T00:00:00.000Z',
    });

    expect(task).toMatchObject({
      description: 'to prod',
      status: 'in_progress',
      priority: 'high',
      dueDate: '2026-12-25T00:00:00.000Z',
    });
  });

  it('persists the task into the store', () => {
    const task = seed();
    expect(taskService.getAll()).toHaveLength(1);
    expect(taskService.findById(task.id)).toEqual(task);
  });

  it('generates a unique id per task', () => {
    const ids = [seed(), seed(), seed()].map((t) => t.id);
    expect(new Set(ids).size).toBe(3);
  });
});

describe('findById', () => {
  it('finds an existing task', () => {
    const task = seed();
    expect(taskService.findById(task.id)).toEqual(task);
  });

  it('returns undefined for an unknown id', () => {
    expect(taskService.findById('nope')).toBeUndefined();
  });
});

describe('getAll', () => {
  it('returns an empty array when the store is empty', () => {
    expect(taskService.getAll()).toEqual([]);
  });

  it('returns a copy, so callers cannot shrink the store by mutating it', () => {
    seed();
    const list = taskService.getAll();
    list.pop();
    expect(taskService.getAll()).toHaveLength(1);
  });
});

describe('getByStatus', () => {
  beforeEach(() => {
    seed({ title: 'A', status: 'todo' });
    seed({ title: 'B', status: 'in_progress' });
    seed({ title: 'C', status: 'done' });
    seed({ title: 'D', status: 'todo' });
  });

  it('returns only tasks with an exactly matching status', () => {
    const todos = taskService.getByStatus('todo');
    expect(todos).toHaveLength(2);
    expect(todos.map((t) => t.title).sort()).toEqual(['A', 'D']);
  });

  it('returns an empty array for a status nothing matches', () => {
    expect(taskService.getByStatus('archived')).toEqual([]);
  });

  /**
   * BUG #1 (see BUGS.md) — the original implementation used
   * `t.status.includes(status)`, i.e. substring matching. That makes
   * `?status=o` match every status containing the letter "o" (todo,
   * in_progress, done) and `?status=do` match both "todo" and "done".
   * A status filter must be an equality check.
   */
  it('does not substring-match: "do" is not a status', () => {
    expect(taskService.getByStatus('do')).toEqual([]);
  });

  it('does not substring-match: "progress" is not a status', () => {
    expect(taskService.getByStatus('progress')).toEqual([]);
  });

  it('does not treat a single letter as a wildcard', () => {
    expect(taskService.getByStatus('o')).toEqual([]);
  });
});

describe('getPaginated', () => {
  beforeEach(() => {
    // 25 numbered tasks make off-by-one errors obvious at a glance.
    for (let i = 1; i <= 25; i++) seed({ title: `Task ${i}` });
  });

  /**
   * BUG #2 (see BUGS.md) — the original computed `offset = page * limit`,
   * so page 1 skipped the first `limit` records entirely. With 1-based page
   * numbers (which the route assumes, since it defaults `page` to 1) the
   * offset must be `(page - 1) * limit`. Symptom: the first record in the
   * store was unreachable through the paginated API.
   */
  it('page 1 returns the FIRST slice, not the second', () => {
    const page1 = taskService.getPaginated(1, 10);
    expect(page1).toHaveLength(10);
    expect(page1[0].title).toBe('Task 1');
    expect(page1[9].title).toBe('Task 10');
  });

  it('page 2 continues where page 1 stopped', () => {
    const page2 = taskService.getPaginated(2, 10);
    expect(page2[0].title).toBe('Task 11');
    expect(page2[9].title).toBe('Task 20');
  });

  it('the last page returns only the remainder', () => {
    const page3 = taskService.getPaginated(3, 10);
    expect(page3).toHaveLength(5);
    expect(page3[0].title).toBe('Task 21');
  });

  it('returns an empty array past the end of the data', () => {
    expect(taskService.getPaginated(99, 10)).toEqual([]);
  });

  it('paging through every page yields each task exactly once', () => {
    const seen = [
      ...taskService.getPaginated(1, 10),
      ...taskService.getPaginated(2, 10),
      ...taskService.getPaginated(3, 10),
    ];
    expect(seen).toHaveLength(25);
    expect(new Set(seen.map((t) => t.id)).size).toBe(25);
  });
});

describe('getStats', () => {
  it('returns zeroed counts for an empty store', () => {
    expect(taskService.getStats()).toEqual({
      todo: 0,
      in_progress: 0,
      done: 0,
      overdue: 0,
    });
  });

  it('counts tasks by status', () => {
    seed({ status: 'todo' });
    seed({ status: 'todo' });
    seed({ status: 'in_progress' });
    seed({ status: 'done' });

    expect(taskService.getStats()).toMatchObject({
      todo: 2,
      in_progress: 1,
      done: 1,
    });
  });

  it('counts a past dueDate on an unfinished task as overdue', () => {
    seed({ status: 'todo', dueDate: '2020-01-01T00:00:00.000Z' });
    expect(taskService.getStats().overdue).toBe(1);
  });

  it('does not count a future dueDate as overdue', () => {
    seed({ status: 'todo', dueDate: '2099-01-01T00:00:00.000Z' });
    expect(taskService.getStats().overdue).toBe(0);
  });

  // Edge case: a task finished after its deadline is late, but it is no
  // longer outstanding work — "overdue" should mean "still owed".
  it('does not count a completed task as overdue even if its dueDate passed', () => {
    seed({ status: 'done', dueDate: '2020-01-01T00:00:00.000Z' });
    expect(taskService.getStats().overdue).toBe(0);
  });

  it('does not count a task with no dueDate as overdue', () => {
    seed({ status: 'todo', dueDate: null });
    expect(taskService.getStats().overdue).toBe(0);
  });
});

describe('update', () => {
  it('merges the supplied fields onto the stored task', () => {
    const task = seed({ title: 'Before', priority: 'low' });
    const updated = taskService.update(task.id, { title: 'After' });

    expect(updated.title).toBe('After');
    expect(updated.priority).toBe('low'); // untouched fields survive
    expect(taskService.findById(task.id).title).toBe('After');
  });

  it('returns null for an unknown id', () => {
    expect(taskService.update('missing', { title: 'x' })).toBeNull();
  });

  it('does not add a task when the id is unknown', () => {
    taskService.update('missing', { title: 'x' });
    expect(taskService.getAll()).toHaveLength(0);
  });

  /**
   * BUG #3 (see BUGS.md) — `{ ...tasks[index], ...fields }` blindly spreads
   * the client body, so a caller could rewrite `id` or `createdAt`. Rewriting
   * `id` made the task unreachable at its own URL and could collide with
   * another task's id. Identity fields must be server-owned.
   */
  it('ignores an attempt to overwrite the id', () => {
    const task = seed();
    const updated = taskService.update(task.id, { id: 'hijacked', title: 'x' });

    expect(updated.id).toBe(task.id);
    expect(taskService.findById(task.id)).toBeDefined();
    expect(taskService.findById('hijacked')).toBeUndefined();
  });

  it('ignores an attempt to overwrite createdAt', () => {
    const task = seed();
    const updated = taskService.update(task.id, {
      createdAt: '1999-01-01T00:00:00.000Z',
    });
    expect(updated.createdAt).toBe(task.createdAt);
  });
});

describe('remove', () => {
  it('deletes the task and reports success', () => {
    const task = seed();
    expect(taskService.remove(task.id)).toBe(true);
    expect(taskService.getAll()).toHaveLength(0);
  });

  it('returns false for an unknown id', () => {
    expect(taskService.remove('missing')).toBe(false);
  });

  it('removes only the targeted task', () => {
    const a = seed({ title: 'A' });
    seed({ title: 'B' });
    taskService.remove(a.id);

    const remaining = taskService.getAll();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].title).toBe('B');
  });
});

describe('completeTask', () => {
  it('sets status to done and stamps completedAt', () => {
    const task = seed({ status: 'todo' });
    const done = taskService.completeTask(task.id);

    expect(done.status).toBe('done');
    expect(Date.parse(done.completedAt)).not.toBeNaN();
  });

  it('persists the change to the store', () => {
    const task = seed();
    taskService.completeTask(task.id);
    expect(taskService.findById(task.id).status).toBe('done');
  });

  it('returns null for an unknown id', () => {
    expect(taskService.completeTask('missing')).toBeNull();
  });

  /**
   * BUG #4 (see BUGS.md) — completeTask hard-coded `priority: 'medium'` into
   * the update, silently destroying the task's real priority on completion.
   * Completing a task says nothing about how important it was; the two
   * fields are unrelated.
   */
  it('preserves the task priority', () => {
    const task = seed({ priority: 'high' });
    expect(taskService.completeTask(task.id).priority).toBe('high');
  });

  it('preserves a low priority too', () => {
    const task = seed({ priority: 'low' });
    expect(taskService.completeTask(task.id).priority).toBe('low');
  });

  it('leaves every other field intact', () => {
    const task = seed({ title: 'Keep me', description: 'and me' });
    const done = taskService.completeTask(task.id);

    expect(done.id).toBe(task.id);
    expect(done.title).toBe('Keep me');
    expect(done.description).toBe('and me');
    expect(done.createdAt).toBe(task.createdAt);
  });
});

describe('_reset', () => {
  it('empties the store', () => {
    seed();
    taskService._reset();
    expect(taskService.getAll()).toEqual([]);
  });
});
