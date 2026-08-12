/**
 * Unit tests for src/utils/validators.js
 *
 * These validators are pure functions: body in, error-string-or-null out.
 * They are the cheapest place to pin down input rules, so they get the
 * most exhaustive edge-case treatment in the suite.
 */

const {
  validateCreateTask,
  validateUpdateTask,
} = require('../../src/utils/validators');

describe('validateCreateTask', () => {
  describe('title', () => {
    it('accepts a normal title', () => {
      expect(validateCreateTask({ title: 'Write tests' })).toBeNull();
    });

    it('rejects a missing title', () => {
      expect(validateCreateTask({})).toMatch(/title is required/);
    });

    it('rejects an empty title', () => {
      expect(validateCreateTask({ title: '' })).toMatch(/title is required/);
    });

    // Edge case: a title of only spaces is "truthy" but semantically empty.
    it('rejects a whitespace-only title', () => {
      expect(validateCreateTask({ title: '   ' })).toMatch(/title is required/);
    });

    // Edge case: JSON bodies can carry any type. A number is not a title.
    it('rejects a non-string title', () => {
      expect(validateCreateTask({ title: 42 })).toMatch(/title is required/);
      expect(validateCreateTask({ title: ['a'] })).toMatch(/title is required/);
      expect(validateCreateTask({ title: null })).toMatch(/title is required/);
    });
  });

  describe('status', () => {
    it.each(['todo', 'in_progress', 'done'])('accepts %s', (status) => {
      expect(validateCreateTask({ title: 'x', status })).toBeNull();
    });

    it('allows status to be omitted (service applies a default)', () => {
      expect(validateCreateTask({ title: 'x' })).toBeNull();
    });

    it('rejects an unknown status', () => {
      expect(validateCreateTask({ title: 'x', status: 'pending' })).toMatch(
        /status must be one of/
      );
    });

    // BUG #6 (see BUGS.md): `body.status &&` short-circuits on '', so an
    // empty-string status skips validation entirely and reaches the store.
    it('rejects an empty-string status', () => {
      expect(validateCreateTask({ title: 'x', status: '' })).toMatch(
        /status must be one of/
      );
    });
  });

  describe('priority', () => {
    it.each(['low', 'medium', 'high'])('accepts %s', (priority) => {
      expect(validateCreateTask({ title: 'x', priority })).toBeNull();
    });

    it('rejects an unknown priority', () => {
      expect(validateCreateTask({ title: 'x', priority: 'urgent' })).toMatch(
        /priority must be one of/
      );
    });

    // BUG #6: same short-circuit as status.
    it('rejects an empty-string priority', () => {
      expect(validateCreateTask({ title: 'x', priority: '' })).toMatch(
        /priority must be one of/
      );
    });
  });

  describe('dueDate', () => {
    it('accepts a valid ISO date', () => {
      expect(
        validateCreateTask({ title: 'x', dueDate: '2026-12-25T00:00:00.000Z' })
      ).toBeNull();
    });

    it('accepts an explicit null dueDate', () => {
      expect(validateCreateTask({ title: 'x', dueDate: null })).toBeNull();
    });

    it('rejects an unparseable dueDate', () => {
      expect(validateCreateTask({ title: 'x', dueDate: 'not-a-date' })).toMatch(
        /dueDate must be a valid ISO date/
      );
    });

    // BUG #6: '' is falsy, so it slips past the guard and is stored verbatim.
    it('rejects an empty-string dueDate', () => {
      expect(validateCreateTask({ title: 'x', dueDate: '' })).toMatch(
        /dueDate must be a valid ISO date/
      );
    });
  });
});

describe('validateUpdateTask', () => {
  // The update validator is deliberately more permissive: every field is
  // optional, because the route merges a partial body onto the stored task.
  it('accepts an empty body', () => {
    expect(validateUpdateTask({})).toBeNull();
  });

  it('accepts a partial body', () => {
    expect(validateUpdateTask({ status: 'done' })).toBeNull();
  });

  it('rejects an empty title when title is present', () => {
    expect(validateUpdateTask({ title: '' })).toMatch(/title must be a non-empty/);
    expect(validateUpdateTask({ title: '  ' })).toMatch(/title must be a non-empty/);
  });

  it('rejects a non-string title when present', () => {
    expect(validateUpdateTask({ title: 99 })).toMatch(/title must be a non-empty/);
  });

  it('rejects an unknown status', () => {
    expect(validateUpdateTask({ status: 'archived' })).toMatch(/status must be one of/);
  });

  it('rejects an unknown priority', () => {
    expect(validateUpdateTask({ priority: 'critical' })).toMatch(
      /priority must be one of/
    );
  });

  it('rejects an invalid dueDate', () => {
    expect(validateUpdateTask({ dueDate: 'yesterday' })).toMatch(
      /dueDate must be a valid ISO date/
    );
  });

  // BUG #6 again, on the update path.
  it('rejects an empty-string status', () => {
    expect(validateUpdateTask({ status: '' })).toMatch(/status must be one of/);
  });
});
