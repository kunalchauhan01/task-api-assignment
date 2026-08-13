# Bugs I found

I wrote the tests before touching any of the code, and ran them against the
codebase as handed over. 30 of them failed. That's where this list comes from —
I wasn't reading the source hunting for problems, the failures pointed at them.

Seven are fixed on this branch. The rest I've written up but left alone, and
I've tried to say honestly why in each case.

If you want to check any of this rather than take my word for it, commit
`b74e041` is the tests-only one. `npm test` there reproduces all 30 failures.

## 1. The status filter matches substrings

`taskService.js` line 9:

```js
const getByStatus = (status) => tasks.filter((t) => t.status.includes(status));
```

`includes` on a string is a substring search, not an equality check. So
`?status=do` comes back with both "todo" and "done". `?status=progress`
returns everything that's in_progress. And `?status=o` returns all three
statuses, because every one of them contains the letter o.

My guess at how this happened: `includes` also exists on arrays, where it is a
proper membership test, and that's almost certainly what was meant. But
`t.status` is a string, so the string version ran instead. Same method name,
completely different behaviour.

The thing I liked about this one is that you'd never find it by hand. Every
real status matches itself, so anything you'd think to try works fine. I only
caught it because I wrote a deliberately silly assertion — `getByStatus('do')`
should return nothing — just to check the filter did what I assumed.

Fixed by using `===`. Status is one of three values, there's no reason to be
doing substring matching on it.

## 2. Pagination skips the first page

This is the one I'd pick if you only want to talk about one.

`taskService.js` line 11:

```js
const offset = page * limit;
```

The route defaults page to 1, so page numbers start at 1 — but this arithmetic
assumes they start at 0. With 25 tasks in the store, `?page=1&limit=10` gives
you tasks 11 to 20. Page 2 gives you 21 to 25. Page 3 gives you nothing.

So the first ten records can't be reached at all. You might think `page=0`
would get them, but the route does `parseInt(page) || 1`, and 0 is falsy, so it
turns back into 1. A client walking through the pages gets a list that looks
complete and is quietly missing its oldest entries.

I found this by seeding 25 tasks called "Task 1" through "Task 25" and
asserting that page 1 starts at Task 1. Numbering them mattered more than I
expected — if I'd created 25 identical tasks, page 1 returns ten items and
looks perfectly fine. The length is right. Only the contents are wrong.

The fix is `(page - 1) * limit`, but that on its own isn't safe, which I only
realised after writing it. `?page=-1` then gives you an offset of -20, and
`slice` treats negative numbers as counting from the end of the array — so it
would quietly hand back real records from the tail instead of an empty page.
The original bug didn't have that problem, so a careless fix here is actually
worse than leaving it. That's why `getPaginated` now clamps page to a minimum
of 1 and holds limit between 1 and 100. The limit cap also stops one request
pulling the whole table, which matters more once this is a real database.

## 3. You can overwrite a task's id

`taskService.js` line 50:

```js
const updated = { ...tasks[index], ...fields };
```

`fields` is the request body, spread straight over the stored task. The update
validator only looks at title, status, priority and dueDate, so anything else
goes through untouched. Which means this works:

```
PUT /tasks/<real-id>  with  {"id": "whatever"}
```

and now the task has a different primary key. It 404s at its own URL, and
nothing stops you giving two tasks the same id, at which point `findById`
returns whichever one it hits first. `createdAt` can be rewritten the same way.

I found this writing edge cases around what a "full update" is supposed to
mean. I put `id` in the body to see what would happen and it just took it.

I put the fix in the service rather than the route, because id and createdAt
being server-owned feels like a property of the data itself, not of one
endpoint. In the route it only protects that one path.

## 4. Completing a task wipes its priority

`taskService.js` line 69:

```js
const updated = {
  ...task,
  priority: 'medium',
  status: 'done',
  completedAt: new Date().toISOString(),
};
```

That `priority: 'medium'` overwrites whatever the task's actual priority was.
Create something as high, complete it, and it comes back medium. The original
value is gone and there's nothing to recover it from.

This is the one I'd actually worry about. It's silent — you get a 200, the
response looks fine, and nothing anywhere hints that a field just got
destroyed. Anything you build on top of this data is wrong, and wrong in a
direction that undercounts, so the numbers still look believable. You wouldn't
notice for months.

My guess is it's copy-paste from the create defaults, where `priority = 'medium'`
is a perfectly reasonable fallback for a field nobody supplied. In
`completeTask` there's no missing field for it to be a fallback for.

I nearly missed it. The test that caught it just checks that completing a task
leaves everything else alone, and I almost didn't write it — completing a task
sets the status, what else is there to check? Turns out that's the wrong
instinct.

Fixed by deleting the line. Completion and priority have nothing to do with
each other.

## 5. An invalid status filter returns an empty list instead of an error

`routes/tasks.js` line 14. `GET /tasks?status=pending` gives you `200 []`,
which looks exactly like "the filter worked and there's nothing matching".

This one only really bites because of bug 14 below — the README documents the
statuses as `pending | in-progress | completed`, but the code only accepts
`todo | in_progress | done`. So if you follow the documentation you get an
empty list and absolutely no indication why. Either of those on its own is
minor. Together they'd cost someone an afternoon.

I noticed it because nothing validated query parameters at all, even though the
body fields get checked pretty carefully on POST and PUT.

Now returns a 400 with the same message the body validators use. It also
handles the case where Express parses `?status=a&status=b` into an array, which
would otherwise silently match nothing.

Worth saying: this makes the endpoint stricter than it was, so a client
currently sending nonsense would start getting errors. I think that's right,
but it is a behaviour change and I'd rather flag it than slip it in.

## 6. Empty strings skip validation completely

`validators.js`, lines 8, 11 and 14 (and the same three in the update
validator):

```js
if (body.status && !VALID_STATUSES.includes(body.status)) {
```

`body.status &&` is a truthiness check and `''` is falsy, so an empty string
short-circuits the whole thing and the enum check never runs. Post a task with
`{"title": "x", "status": ""}` and you get a 201 and a task with an empty
status.

The destructuring default in `create` doesn't save you either, because
`status = 'todo'` only kicks in for `undefined`, not `''`.

One task like that does a surprising amount of damage. It's invisible to every
status filter. `getStats` doesn't count it in any bucket, so the stats totals
stop adding up to the number of tasks. But `GET /tasks` still returns it, so
the list and the stats openly disagree with each other.

Found it going through each optional field with the same set of values —
missing, null, empty string, wrong type. The empty string column is usually
where truthiness checks fall over.

Fixed by checking `!== undefined` instead. dueDate is the one exception —
`null` is a legitimate value there since a task genuinely might not have a
deadline, so that stays allowed.

## 7. Every error comes back as a 500

`app.js` line 9. The handler hardcodes `res.status(500)`.

`express.json()` already throws a SyntaxError with `status = 400` on it when
the body won't parse. The handler ignores that and reports it as a server
error. So the client is told the server broke when actually their request was
malformed, and the sensible response to a 500 — retry — will fail identically
forever. Meanwhile every client typo shows up in your logs as a server
incident, which is a good way to lose real 500s in the noise.

Found it sending a deliberately broken JSON body while writing POST edge cases.

The handler now uses `err.status` if there is one. 5xx still logs the stack and
returns a generic message rather than leaking internals — there's a test that
puts a fake connection string in an error and checks it doesn't come back in
the response.

I also added a JSON 404 for unmatched routes while I was in there. They were
falling through to Express's default HTML error page, which breaks anything
expecting the API to always return JSON.

---

# Things I found but didn't fix

The brief asked for one fix and I did seven, so I want to be clear about where
I stopped and why. Roughly: if there was one obviously correct answer, I fixed
it. If it was a decision someone should actually make — especially one that
changes behaviour clients might depend on — I've written it up instead.

**PUT is documented as a full update but behaves like a partial one.** The
README says "Full update of a task" and PUT normally means replacement, but the
implementation merges. `PUT` with an empty body returns 200 and changes
nothing. Both readings are defensible. Making it a real replacement breaks
anyone currently relying on partial updates, and I don't know who that is. I've
tested the current behaviour so at least it's written down.

**completedAt is only maintained on one of the two paths that can complete a
task.** `PATCH /complete` sets it. `PUT` with `{"status": "done"}` doesn't, so
you can end up with a task that's done and has no completion time. Worse, going
the other way — putting a done task back to todo — leaves the old completedAt
sitting there, so it looks finished and open at the same time. The proper fix
is a rule about how completedAt is derived from status changes wherever they
come from, which is a design change and tangled up with the PUT question above.

**The paginated response has no metadata.** You get a bare array, so a client
can't know the total, the number of pages, or whether it's reached the end
without asking for a page and getting nothing. Can't render "page 1 of 4".
Changing it to `{ data, total, page, limit }` breaks every existing consumer
though, so it's a v2 thing or something behind a flag.

**There's no `GET /tasks/:id`.** `findById` exists and is exported but nothing
uses it, so you can create a task and then have no way to fetch just that one.
That's a missing feature rather than a bug and adding endpoints wasn't the
brief. If it does get added it needs to go *after* the `/stats` route, or
Express will match `/tasks/stats` as an id of "stats". I've left a test
guarding that ordering.

**`getAll` returns a shallow copy.** `[...tasks]` copies the array so you can't
add or remove entries from outside, but the task objects inside are the same
references — `getAll()[0].title = 'x'` mutates the store. Nothing currently
does that, and deep-cloning on every read costs something real to defend
against a bug nobody's written yet.

**Completing an already-completed task resets completedAt.** Whether that's
wrong depends on what the endpoint is supposed to mean. "Mark complete" should
probably be a no-op the second time; "record a completion" should probably
refresh. I don't know which was intended.

**The README and the assignment brief disagree about the status enum.** README
says `pending | in-progress | completed`, the brief and the validators say
`todo | in_progress | done`. The README's own example request can't match
anything. I did correct this one in the README since it's the cheapest bug here
and the most likely to waste someone's first day.

**The store is a module-level array.** The README says this is deliberate for
the exercise so I've left it entirely alone, but for completeness: data's gone
on restart, it can't run on more than one process, and there's no locking, so
two updates to the same task at the same time are last-write-wins with the
loser thrown away silently.

---

# Coverage

```
File             | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
-----------------|---------|----------|---------|---------|------------------
All files        |   98.88 |    97.32 |   97.05 |   98.78 |
 src             |      90 |    81.81 |      75 |      90 |
  app.js         |      90 |    81.81 |      75 |      90 | 56-57
 src/routes      |     100 |      100 |     100 |     100 |
  tasks.js       |     100 |      100 |     100 |     100 |
 src/services    |     100 |    96.55 |     100 |     100 |
  taskService.js |     100 |    96.55 |     100 |     100 | 48
 src/utils       |     100 |      100 |     100 |     100 |
  validators.js  |     100 |      100 |     100 |     100 |

Test Suites: 5 passed, 5 total
Tests:       143 passed, 143 total
```

The two uncovered bits are on purpose. `app.js:56-57` is the `app.listen()`
call, which is deliberately unreachable from tests — it's behind
`require.main === module` so the app can be imported without grabbing a port.
Covering it would mean testing Node rather than my code. `taskService.js:48` is
the `counts[t.status] !== undefined` guard in `getStats`, which became
unreachable once bug 6 was fixed, since you can no longer store a status
outside the enum. I left the guard in rather than delete a working safety net
to chase a number.
