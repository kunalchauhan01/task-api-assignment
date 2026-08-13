const VALID_STATUSES = ['todo', 'in_progress', 'done'];
const VALID_PRIORITIES = ['low', 'medium', 'high'];

const MAX_ASSIGNEE_LENGTH = 100;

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

/**
 * Rules for the assign endpoint. Reasoning for each is in NOTES.md, but
 * briefly: null means unassign, '' is rejected because it leaves a task
 * looking assigned to nobody, and there's a length cap because an unbounded
 * client string going into storage is asking for trouble.
 *
 * hasOwnProperty rather than a truthiness check, because "you didn't send
 * the field" and "you sent null" need different answers, and a truthiness
 * check collapses them. Called via Object.prototype since a JSON body could
 * contain its own hasOwnProperty key.
 */
const validateAssignee = (body) => {
  if (!Object.prototype.hasOwnProperty.call(body, 'assignee')) {
    return 'assignee is required';
  }
  if (body.assignee === null) {
    return null;
  }
  if (typeof body.assignee !== 'string') {
    return 'assignee must be a string, or null to unassign';
  }
  if (body.assignee.trim() === '') {
    return 'assignee must be a non-empty string, or null to unassign';
  }
  // Measured after trimming, so trailing spaces can't push a real name over.
  if (body.assignee.trim().length > MAX_ASSIGNEE_LENGTH) {
    return `assignee must be ${MAX_ASSIGNEE_LENGTH} characters or fewer`;
  }
  return null;
};

module.exports = {
  validateCreateTask,
  validateUpdateTask,
  validateStatusFilter,
  validateAssignee,
  VALID_STATUSES,
  VALID_PRIORITIES,
  MAX_ASSIGNEE_LENGTH,
};
