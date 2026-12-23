/** A short random id for something inside a course (a block's item, a choice, a canvas element). Not for secrets. */
export const uid = () => Math.random().toString(36).slice(2, 10);
