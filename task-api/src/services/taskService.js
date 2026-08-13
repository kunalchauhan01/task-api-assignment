const { v4: uuidv4 } = require('uuid');

let tasks = [];

// The server owns these. A client shouldn't be able to rewrite them through
// an update body — see bug 3 in BUGS.md.
const IMMUTABLE_FIELDS = ['id', 'createdAt'];

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

const getAll = () => [...tasks];

const findById = (id) => tasks.find((t) => t.id === id);

// Was t.status.includes(status), which is a substring search on a string —
// so ?status=do matched both "todo" and "done". Status is one of three
// values, so it just needs ===. (bug 1)
const getByStatus = (status) => tasks.filter((t) => t.status === status);

/**
 * Used to be `page * limit`, but the route defaults page to 1, so pages are
 * 1-based while the maths was 0-based. Page 1 returned records 11-20 and the
 * first ten couldn't be reached at all. (bug 2)
 *
 * The clamping is not optional. `(page - 1) * limit` on its own means
 * page=-1 gives you a negative offset, and slice reads negative indices from
 * the end of the array — so it'd quietly return real records from the tail
 * instead of an empty page. That'd be worse than the original bug.
 */
const getPaginated = (page, limit) => {
  const safePage = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
  const safeLimit =
    Number.isFinite(limit) && limit >= 1
      ? Math.min(Math.floor(limit), MAX_LIMIT)
      : DEFAULT_LIMIT;

  const offset = (safePage - 1) * safeLimit;
  return tasks.slice(offset, offset + safeLimit);
};

const getStats = () => {
  const now = new Date();
  const counts = { todo: 0, in_progress: 0, done: 0 };
  let overdue = 0;

  tasks.forEach((t) => {
    if (counts[t.status] !== undefined) counts[t.status]++;
    // Overdue means still owed. A finished task might have been late, but
    // it isn't outstanding work any more.
    if (t.dueDate && t.status !== 'done' && new Date(t.dueDate) < now) {
      overdue++;
    }
  });

  return { ...counts, overdue };
};

const create = ({
  title,
  description = '',
  status = 'todo',
  priority = 'medium',
  dueDate = null,
}) => {
  const task = {
    id: uuidv4(),
    title,
    description,
    status,
    priority,
    dueDate,
    // Set from creation so clients never have to tell "key missing" apart
    // from "nobody assigned". Added with the assign feature.
    assignee: null,
    completedAt: null,
    createdAt: new Date().toISOString(),
  };
  tasks.push(task);
  return task;
};

/**
 * Was `{ ...tasks[index], ...fields }` with nothing filtered out. Since
 * `fields` is the raw request body and the validator only inspects four
 * known keys, anything else went straight through — including `id`, which
 * meant you could PUT a new primary key onto a task and orphan it. (bug 3)
 */
const update = (id, fields) => {
  const index = tasks.findIndex((t) => t.id === id);
  if (index === -1) return null;

  const safeFields = { ...fields };
  IMMUTABLE_FIELDS.forEach((field) => delete safeFields[field]);

  const updated = { ...tasks[index], ...safeFields };
  tasks[index] = updated;
  return updated;
};

const remove = (id) => {
  const index = tasks.findIndex((t) => t.id === id);
  if (index === -1) return false;

  tasks.splice(index, 1);
  return true;
};

// This used to also set `priority: 'medium'`, which silently destroyed the
// task's real priority every time one was completed. Nothing about finishing
// a task says anything about how important it was. (bug 4)
const completeTask = (id) => {
  const index = tasks.findIndex((t) => t.id === id);
  if (index === -1) return null;

  const updated = {
    ...tasks[index],
    status: 'done',
    completedAt: new Date().toISOString(),
  };

  tasks[index] = updated;
  return updated;
};

// Passing null unassigns. Reassignment is allowed rather than rejected —
// reasoning is in NOTES.md. Names are trimmed so " Ada" and "Ada" don't end
// up as two different people in the data.
const assign = (id, assignee) => {
  const index = tasks.findIndex((t) => t.id === id);
  if (index === -1) return null;

  const updated = {
    ...tasks[index],
    assignee: typeof assignee === 'string' ? assignee.trim() : null,
  };

  tasks[index] = updated;
  return updated;
};

const _reset = () => {
  tasks = [];
};

module.exports = {
  getAll,
  findById,
  getByStatus,
  getPaginated,
  getStats,
  create,
  update,
  remove,
  completeTask,
  assign,
  _reset,
  DEFAULT_LIMIT,
  MAX_LIMIT,
};
