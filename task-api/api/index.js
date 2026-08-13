/**
 * Vercel serverless entrypoint.
 *
 * An Express app is itself a `(req, res)` handler, so it can be exported
 * directly as a Vercel Node function. `src/app.js` only calls `app.listen()`
 * when it is the main module, so importing it here starts no server — Vercel
 * owns the request lifecycle.
 *
 * Caveat worth stating plainly: the task store is an in-memory array. On
 * serverless it lives inside one warm lambda instance, so data survives while
 * that instance is warm and disappears when it is recycled, and two concurrent
 * instances do not share it. Fine for a demo, not a property of the code.
 * See NOTES.md.
 */
module.exports = require('../src/app');
