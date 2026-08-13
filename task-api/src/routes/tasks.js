const express = require('express');
const router = express.Router();
const taskService = require('../services/taskService');
const {
  validateCreateTask,
  validateUpdateTask,
  validateStatusFilter,
  validateAssignee,
} = require('../utils/validators');

// Keep /stats above anything shaped like /:id. Express matches in the order
// routes are declared, so a GET /tasks/:id added above this would swallow
// "stats" as an id. There's a test guarding it.
router.get('/stats', (req, res) => {
  const stats = taskService.getStats();
  res.json(stats);
});

router.get('/', (req, res) => {
  const { status, page, limit } = req.query;

  if (status !== undefined) {
    const error = validateStatusFilter(status);
    if (error) {
      return res.status(400).json({ error });
    }
    return res.json(taskService.getByStatus(status));
  }

  if (page !== undefined || limit !== undefined) {
    // Parsing belongs here since it's an HTTP concern, but the range
    // clamping lives in the service so the store is protected from any
    // caller, not just this one.
    const tasks = taskService.getPaginated(
      parseInt(page, 10),
      parseInt(limit, 10)
    );
    return res.json(tasks);
  }

  res.json(taskService.getAll());
});

router.post('/', (req, res) => {
  const error = validateCreateTask(req.body);
  if (error) {
    return res.status(400).json({ error });
  }

  const task = taskService.create(req.body);
  res.status(201).json(task);
});

router.put('/:id', (req, res) => {
  const error = validateUpdateTask(req.body);
  if (error) {
    return res.status(400).json({ error });
  }

  const task = taskService.update(req.params.id, req.body);
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }

  res.json(task);
});

router.delete('/:id', (req, res) => {
  const deleted = taskService.remove(req.params.id);
  if (!deleted) {
    return res.status(404).json({ error: 'Task not found' });
  }

  res.status(204).send();
});

router.patch('/:id/complete', (req, res) => {
  const task = taskService.completeTask(req.params.id);
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }

  res.json(task);
});

// PATCH /tasks/:id/assign  —  body: { "assignee": "name" } or { "assignee": null }
//
// Validation runs before the lookup, same as PUT above. Partly for
// consistency, but also so a bad body doesn't 400 for real ids and 404 for
// made-up ones, which would let you probe which ids exist.
router.patch('/:id/assign', (req, res) => {
  const error = validateAssignee(req.body);
  if (error) {
    return res.status(400).json({ error });
  }

  const task = taskService.assign(req.params.id, req.body.assignee);
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }

  res.json(task);
});

module.exports = router;
