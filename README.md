# Take-Home Assignment — The Untested API

> ## Submission — Kunal Chauhan
>
> My write-up is in **[BUGS.md](./BUGS.md)** (what I found and what I fixed)
> and **[NOTES.md](./NOTES.md)** (why I made the choices I did, what surprised
> me, and what I'd want to know before this shipped).
>
> ```bash
> cd task-api && npm install && npm test
> ```
>
> 143 tests, around 99% coverage. I found 15 bugs and fixed 7 of them —
> the substring status filter, the pagination off-by-one, client-writable
> `id` and `createdAt`, priority being wiped on completion, invalid filters
> returning an empty list instead of an error, empty strings skipping
> validation, and client errors coming back as 500s. The rest are written up
> with my reasoning for leaving them.
>
> One thing worth knowing about the history: I committed the tests first,
> before fixing anything, and 30 of them were failing at that point. Each
> failure is one of the bugs. So rather than taking the report on trust:
>
> ```bash
> git checkout b74e041   # the tests-only commit
> npm test               # 30 failures
> git checkout -
> ```

---

A 2-day take-home assignment. You'll read unfamiliar code, write tests, track down bugs, and ship a small feature.

Read **[ASSIGNMENT.md](./ASSIGNMENT.md)** for the full brief before you start.

---

## A note on AI tools

You're welcome to use AI tools. What we're evaluating is your ability to read and reason about unfamiliar code — so your submission should reflect your own understanding, not just generated output.

Concretely:
- For each bug you report: include where in the code it lives and why it happens
- For the feature you implement: briefly explain the design decisions you made
- If something surprised you or you had to make a tradeoff, say so

---

## Getting Started

**Prerequisites:** Node.js 18+

```bash
cd task-api
npm install
npm start        # runs on http://localhost:3000
```

**Tests:**

```bash
npm test           # run test suite
npm run coverage   # run with coverage report
```

---

## Project Structure

```
task-api/
  src/
    app.js                  # Express app setup
    routes/tasks.js         # Route handlers
    services/taskService.js # Business logic + in-memory data store
    utils/validators.js     # Input validation helpers
  tests/                    # Your tests go here
  package.json
  jest.config.js
ASSIGNMENT.md               # Full brief — read this first
```

> The data store is in-memory. It resets every time the server restarts.

---

## API Reference

| Method   | Path                      | Description                              |
|----------|---------------------------|------------------------------------------|
| `GET`    | `/tasks`                  | List all tasks. Supports `?status=`, `?page=`, `?limit=` |
| `POST`   | `/tasks`                  | Create a new task                        |
| `PUT`    | `/tasks/:id`              | Full update of a task                    |
| `DELETE` | `/tasks/:id`              | Delete a task (returns 204)              |
| `PATCH`  | `/tasks/:id/complete`     | Mark a task as complete                  |
| `GET`    | `/tasks/stats`            | Counts by status + overdue count         |
| `PATCH`  | `/tasks/:id/assign`       | Assign a task to a user — ✅ implemented |

### Task shape

```json
{
  "id": "uuid",
  "title": "string",
  "description": "string",
  "status": "todo | in_progress | done",
  "priority": "low | medium | high",
  "dueDate": "ISO 8601 or null",
  "assignee": "string or null",
  "completedAt": "ISO 8601 or null",
  "createdAt": "ISO 8601"
}
```

> **Corrected — this was bug #14.** The original README documented the status
> enum as `pending | in-progress | completed`, but `validators.js` (and
> `ASSIGNMENT.md`) only accept `todo | in_progress | done`. The sample request
> below used `?status=pending`, which could never match anything — and because
> an unknown status returned `200 []` rather than an error (bug #5), anyone
> following the documentation got an empty list with no hint as to why.
> `assignee` is new, added with the feature.

### Sample requests

**Create a task**
```bash
curl -X POST http://localhost:3000/tasks \
  -H "Content-Type: application/json" \
  -d '{"title": "Write tests", "priority": "high"}'
```

**List tasks with filter**
```bash
curl "http://localhost:3000/tasks?status=todo"
curl "http://localhost:3000/tasks?page=1&limit=10"
```

**Mark complete**
```bash
curl -X PATCH http://localhost:3000/tasks/<id>/complete
```

**Assign a task** _(new — see [NOTES.md](./NOTES.md) for the design decisions)_
```bash
# assign
curl -X PATCH http://localhost:3000/tasks/<id>/assign \
  -H "Content-Type: application/json" \
  -d '{"assignee": "Ada Lovelace"}'

# unassign — null is the only value that clears the field
curl -X PATCH http://localhost:3000/tasks/<id>/assign \
  -H "Content-Type: application/json" \
  -d '{"assignee": null}'

# 400 — an empty string is rejected rather than silently stored
curl -X PATCH http://localhost:3000/tasks/<id>/assign \
  -H "Content-Type: application/json" \
  -d '{"assignee": ""}'
```

| Case | Response |
|---|---|
| Valid name | `200` with the updated task (name trimmed) |
| `null` | `200`, assignee cleared |
| `""` or whitespace-only | `400 assignee must be a non-empty string, or null to unassign` |
| Field missing | `400 assignee is required` |
| Not a string | `400 assignee must be a string, or null to unassign` |
| Over 100 chars | `400 assignee must be 100 characters or fewer` |
| Unknown task id | `404 Task not found` |
| Already assigned | `200` — reassignment is allowed by design, not a 409 |

---

## What to Submit

See [ASSIGNMENT.md](./ASSIGNMENT.md) for full submission requirements. At minimum, include:

- **Test files** — covering the endpoints and edge cases you identified
- **Bug report** — what you found, where in the code, and why it's a bug (not just symptoms)
- **At least one fix** — with a note on your approach
- **`PATCH /tasks/:id/assign` implementation** — plus a short explanation of any design decisions (validation, edge cases, etc.)
