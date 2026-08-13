# Notes

## How I approached it

I wrote the whole test suite first, before changing anything, and committed it
while it was still failing. 30 tests failed on that commit and each failure was
a real bug.

I did it that way for two reasons. If I'd fixed things as I found them I'd have
no way to show they were ever broken — the bug report would just be a list of
claims. This way you can check out `b74e041` and watch the failures yourself.
The other reason is that it kept me honest about what "correct" meant. I wrote
the assertions against what the README says the API does, not against what the
code actually does, so I couldn't accidentally write a bug down as expected
behaviour.

Ended up with 143 tests and about 99% coverage, though I'd take the coverage
number with a pinch of salt — it tells you what ran, not whether the assertions
were worth anything.

## Decisions on the assign endpoint

The brief left the interesting bits open, so here's what I picked and why.

**An empty string is a 400, not a silent unassign.** If you store `""` you end
up with a task that looks assigned in the JSON but doesn't name anyone, which
is the worst of both. In a UI it'd just render blank. Realistically an empty
assignee means someone submitted a form without filling it in, and that's worth
telling them about rather than saving.

**`null` means unassign.** Something has to mean "nobody", because handing work
back to the pool is a normal thing to do. Once empty string is rejected, null
is the only unambiguous option left. I didn't want to overload `""` to mean
both "you sent me nothing" and "please clear this", because then the server
can't tell them apart.

**Reassigning is allowed rather than a 409.** This is the one I went back and
forth on most. The argument for 409 is that it stops you clobbering someone
else's assignment, and that's a real concern. But people leave, work gets
moved around, tickets get handed over — that's ordinary, not an error. Making
clients unassign first and then assign adds a whole extra failure mode: if the
second call fails you've got a task assigned to nobody and that's not what
anyone wanted.

The other thing is that a 409 doesn't actually fix the race it's worried about.
Two clients can both read the task as unassigned, both assign, and one still
loses. If you want to solve that properly you need a version field and
optimistic locking, and I'd rather do that than put in something that looks
like a fix. If you disagree it's a one-line change — the existing assignment is
right there in `assign()`.

**Names get trimmed.** Otherwise " Ada" and "Ada" are two different people as
far as the data's concerned, and the first report that groups by assignee
splits them.

**Capped at 100 characters.** The number's arbitrary, having a cap isn't. An
unbounded string from a client going straight into storage is asking for
trouble, and it'll overflow whatever column this becomes when the array is
replaced with a database. Length is checked after trimming so trailing spaces
can't push a real name over.

**Validation runs before the id lookup**, same as the existing PUT handler
does. Partly consistency, but also: if a bad body 404'd for ids that don't
exist and 400'd for ones that do, you could use the status code to work out
which task ids are real.

**Completed tasks can still be assigned.** Handing finished work to someone to
review seems legitimate and I couldn't think of what blocking it would buy.

**Every task gets `assignee: null`** from creation rather than the key only
appearing once someone's assigned. That way clients never have to tell
"property missing" apart from "deliberately empty". It does technically change
the shape of the POST response, which I'm aware is a contract change.

## What surprised me

The bug I nearly missed was the quiet one. `completeTask` resetting priority to
medium is silent data loss on a successful response — nothing in the API
surface hints at it, and it corrupts exactly the field you'd want to report on.
The test that caught it just checks that completing a task leaves the rest of
it alone, and I genuinely almost didn't bother writing it. Complete sets the
status, what else is there to check? So the tests that felt pointless were the
ones that found things, which I should probably remember.

`includes` doing two different jobs got me too. `getByStatus` reads as fine at
a glance, because on an array `includes` is a membership test and that's
obviously what was meant. But it's a string, so it was doing substring
matching. You'd never catch that manually — every real status matches itself,
so anything you'd naturally type in works.

Two of the bugs are much worse together than apart. The README documenting the
wrong status enum is a typo. Invalid statuses returning an empty array instead
of an error is a bit sloppy. But put them together and anyone following the
documentation gets an empty list with no clue why, and that's a genuinely
expensive afternoon.

The last one is that fixing a bug carelessly can leave you worse off. The
obvious fix for the pagination off-by-one is `(page - 1) * limit`, but then a
negative page gives you a negative offset, and `slice` reads negative numbers
from the end of the array — so you'd start quietly serving records from the
tail. The original bug didn't do that. I only spotted it because I'd written
the hostile-input pagination tests before making the fix, which was luck as
much as anything.

## What I'd test next

Concurrency, mainly. Everything I wrote runs sequentially, but the store is a
plain array with read-modify-write updates and no locking, so two overlapping
PUTs to the same task are last-write-wins and the losing one vanishes without a
trace. I'd want to fire parallel writes at one task and see what actually
survives — less to fix it than to find out whether the current answer is
acceptable, since the real fix is a design change.

Property-based tests on the pagination. That's the classic case for them:
generate a random store size, page size and page number, then assert that
walking every page gives you each task exactly once in order. There's a
hand-written version of that in the suite already, but a generated one would
have found the negative-offset problem without me having to think of it.

Anything time-dependent, with the clock frozen. `getStats().overdue` and
`completedAt` both call `new Date()` directly. My tests use dates far enough in
the past and future to be safe, which works but is a bit of a smell — the
actual boundary, a task due right now, isn't tested and can't be without
injecting the clock.

Also payload size limits and content types. Nothing currently covers a huge
body, or a Content-Type that isn't JSON. `express.json()` has defaults for some
of that and I'd rather know what they are than assume.

One more: a test that runs every example in the README verbatim. A couple of
the bugs here are really documentation drifting away from the implementation,
and that would catch it mechanically.

## Questions I'd want answered before this went to production

What replaces the in-memory store, and when. That decision drives most of the
others — whether completedAt becomes derived state, whether assignee turns into
a foreign key, how concurrency gets handled.

Whether assignee should be a person or just a name. I built it as the brief
described, a free-text string, and that's fine for the exercise but wrong for
production: names aren't unique, you can't reliably look up someone's tasks,
and nothing connects to an actual account. Worth deciding before launch,
because retrofitting a proper reference later means migrating whatever text has
accumulated.

What PUT is supposed to mean, since the docs and the implementation currently
disagree. Somebody's going to build against one of them.

Who owns completedAt. Right now one endpoint maintains it and another doesn't,
and you can produce records that contradict themselves.

Whether the paginated response should carry metadata. Much cheaper to change
now than after anyone's integrated.

Whether authentication is planned. Everything's open at the moment, and the
assign feature makes that sharper — anyone can reassign anyone's work and
there's no record of who did it.

And whether any of these bugs are already live. If they are, fixing the
priority one is easy but there may be completed tasks whose real priority is
already unrecoverable, and sorting that out is more work than the fix.

## Running it

```bash
cd task-api
npm install
npm test
npm run coverage
npm start
```

To see the bugs:

```bash
git checkout b74e041
npm test          # 30 failures
git checkout -
```

## On AI

I used an AI assistant while working on this, which the README says is fine.
The decisions and the reasoning are mine — which behaviours to assert, what
each failure actually meant, where to draw the line between fixing something
and writing it up. A couple of the calls go against the more obvious option,
like allowing reassignment instead of returning a 409, and I'm happy to defend
those. Everything in the bug report is reproducible from the tests-only commit,
so none of it depends on you taking my word for it.
