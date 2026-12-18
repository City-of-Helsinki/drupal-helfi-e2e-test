/** Decision-making body used as a starting point for finding documents, minutes and members. */
export const POLICYMAKER_PATH = '/fi/paattajat/kaupunginhallitus';

/** An official's page, which lists their recent decisions and links to all of them. */
export const OFFICIAL_PATH = '/fi/paattajat/pormestari';

/** Links to the recent decisions on an official's page. */
export const RECENT_DECISION_LINK = '#recent-decisions a[href*="/asia/"]';

/** A case that is known to have several decisions and public attachments. */
export const CASE_WITH_HISTORY = { path: '/fi/asia/hel-2023-004191', diaryNumber: 'HEL 2023-004191' };
