const VALID_STATUSES = ['todo', 'in_progress', 'done'];
const VALID_PRIORITIES = ['low', 'medium', 'high'];

/**
 * These guards used to be written as `if (body.status && ...)`. That's a
 * truthiness check, and '' is falsy, so an empty string short-circuited the
 * whole thing and never got validated at all. Checking `!== undefined`
 * instead means "was this field sent?" rather than "is it non-empty?".
 * (bug 6)
 *
 * dueDate is the exception — null is a real value there, since a task might
 * genuinely not have a deadline.
 */
const validateCreateTask = (body) => {
  if (!body.title || typeof body.title !== 'string' || body.title.trim() === '') {
    return 'title is required and must be a non-empty string';
  }
  if (body.status !== undefined && !VALID_STATUSES.includes(body.status)) {
    return `status must be one of: ${VALID_STATUSES.join(', ')}`;
  }
  if (body.priority !== undefined && !VALID_PRIORITIES.includes(body.priority)) {
    return `priority must be one of: ${VALID_PRIORITIES.join(', ')}`;
  }
  if (
    body.dueDate !== undefined &&
    body.dueDate !== null &&
    isNaN(Date.parse(body.dueDate))
  ) {
    return 'dueDate must be a valid ISO date string';
  }
  return null;
};

// Same rules, except every field is optional here because the route merges a
// partial body onto the stored task.
const validateUpdateTask = (body) => {
  if (
    body.title !== undefined &&
    (typeof body.title !== 'string' || body.title.trim() === '')
  ) {
    return 'title must be a non-empty string';
  }
  if (body.status !== undefined && !VALID_STATUSES.includes(body.status)) {
    return `status must be one of: ${VALID_STATUSES.join(', ')}`;
  }
  if (body.priority !== undefined && !VALID_PRIORITIES.includes(body.priority)) {
    return `priority must be one of: ${VALID_PRIORITIES.join(', ')}`;
  }
  if (
    body.dueDate !== undefined &&
    body.dueDate !== null &&
    isNaN(Date.parse(body.dueDate))
  ) {
    return 'dueDate must be a valid ISO date string';
  }
  return null;
};

/**
 * Nothing validated the ?status= query param before, so a typo came back as
 * 200 with an empty array — impossible to tell apart from "no matches".
 * (bug 5)
 *
 * The typeof check matters: Express turns ?status=a&status=b into an array,
 * so this isn't guaranteed to be a string even though it came off a URL.
 */
const validateStatusFilter = (status) => {
  if (typeof status !== 'string' || !VALID_STATUSES.includes(status)) {
    return `status must be one of: ${VALID_STATUSES.join(', ')}`;
  }
  return null;
};

module.exports = {
  validateCreateTask,
  validateUpdateTask,
  validateStatusFilter,
  VALID_STATUSES,
  VALID_PRIORITIES,
};
