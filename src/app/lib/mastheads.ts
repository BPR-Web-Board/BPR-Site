export const MASTHEAD_ARCHIVE_SLUG = "(?:spring|fall)-[0-9]{4}-masthead(?:-[0-9]+)?|masthead-(?:spring|fall)-[0-9]{4}";

export const isMastheadArchiveSlug = (slug: string) =>
  new RegExp(`^(?:${MASTHEAD_ARCHIVE_SLUG})$`).test(slug);
