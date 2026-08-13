const express = require('express');
const taskRoutes = require('./routes/tasks');

const app = express();

app.use(express.json());
app.use('/tasks', taskRoutes);

// Just so the deployed URL isn't a bare 404. Doubles as a health check.
app.get('/', (req, res) => {
  res.json({
    name: 'Task Manager API',
    endpoints: [
      'GET    /tasks',
      'GET    /tasks?status=todo|in_progress|done',
      'GET    /tasks?page=1&limit=10',
      'GET    /tasks/stats',
      'POST   /tasks',
      'PUT    /tasks/:id',
      'DELETE /tasks/:id',
      'PATCH  /tasks/:id/complete',
      'PATCH  /tasks/:id/assign',
    ],
  });
});

// Unmatched routes were falling through to Express's default HTML error
// page, which breaks anything assuming this API always returns JSON.
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

/**
 * This used to hardcode a 500 for everything. express.json() throws a
 * SyntaxError with status 400 already on it when a body won't parse, so a
 * malformed request was being reported as the server's fault — and the
 * obvious response to a 500, retrying, could never work. (bug 7)
 */
// eslint-disable-next-line no-unused-vars -- Express spots error middleware
// by counting parameters, so `next` has to stay even though it's unused.
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;

  if (status >= 500) {
    console.error(err.stack);
    return res.status(status).json({ error: 'Internal server error' });
  }

  // Client's fault — say what was wrong, but don't hand back a stack trace.
  res.status(status).json({ error: err.message || 'Bad request' });
});

const PORT = process.env.PORT || 3000;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Task API running on port ${PORT}`);
  });
}

module.exports = app;
