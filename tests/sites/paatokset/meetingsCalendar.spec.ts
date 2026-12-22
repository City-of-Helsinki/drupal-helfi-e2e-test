import { expect, type Page, test } from '@playwright/test';
import { logger } from '../../../utils/logger';

type MeetingsResponse = { data: Record<string, unknown[]> };

const PATH = '/fi/kokouskalenteri';
const API_PATH = '/fi/ahjo_api/meetings';
const MONTHS_PER_REQUEST = 3;

/** Meetings are fetched a quarter at a time. Get the first month of it as YYYY-MM. */
const getQuarterStart = (date: Date): string => {
  const month = Math.floor(date.getMonth() / MONTHS_PER_REQUEST) * MONTHS_PER_REQUEST + 1;
  return `${date.getFullYear()}-${String(month).padStart(2, '0')}`;
};

const addMonths = (date: Date, months: number) => new Date(date.getFullYear(), date.getMonth() + months, 1);

const getMonthTitle = (date: Date): RegExp => {
  const month = new Intl.DateTimeFormat('fi', { month: 'long' }).format(date);
  return new RegExp(`^\\s*${month} ${date.getFullYear()}\\s*$`, 'i');
};

const getCalendar = (page: Page) => {
  const root = page.locator('#meetings-calendar');

  return {
    title: root.getByRole('heading', { level: 2 }),
    grid: root.locator('.meetings-calendar__grid'),
    dates: root.locator('.meetings-calendar__day__header span:last-child'),
    meetings: root.locator('.meetings-calendar__meeting'),
    previous: root.getByRole('button', { name: 'Edellinen kuukausi' }),
    next: root.getByRole('button', { name: 'Seuraava kuukausi' }),
  };
};

test.describe('Meetings calendar', () => {
  test('Shows the meetings of the current month', async ({ page }) => {
    const currentQuarter = getQuarterStart(new Date());
    const responsePromise = page.waitForResponse((response) =>
      response.url().includes(`${API_PATH}?month=${currentQuarter}`),
    );
    await page.goto(PATH);
    const response = await responsePromise;
    expect(response.status()).toBe(200);
    const { data }: MeetingsResponse = await response.json();

    const { title, grid, dates, meetings } = getCalendar(page);
    await expect(title).toHaveText(getMonthTitle(new Date()));
    await expect(grid).toBeVisible();

    // The grid has only weekdays, with dates shown as "1.12.".
    const visibleDates = await dates.allInnerTexts();
    expect(visibleDates.length).toBeGreaterThanOrEqual(20);

    const expectedCount = Object.entries(data)
      .filter(([date]) => {
        const [, month, day] = date.split('-').map(Number);
        return visibleDates.includes(`${day}.${month}.`);
      })
      .reduce((count, [, dayMeetings]) => count + dayMeetings.length, 0);
    await expect(meetings).toHaveCount(expectedCount);
  });

  test('Month can be changed', async ({ page }) => {
    const requestedMonths: (string | null)[] = [];
    page.on('response', (response) => {
      const url = new URL(response.url());
      if (url.pathname === API_PATH && response.ok()) {
        requestedMonths.push(url.searchParams.get('month'));
      }
    });

    await page.goto(PATH);
    const { title, grid, previous, next } = getCalendar(page);
    const now = new Date();
    await expect(title).toHaveText(getMonthTitle(now));

    await previous.click();
    await expect(title).toHaveText(getMonthTitle(addMonths(now, -1)));
    await expect(grid).toBeVisible();

    await next.click();
    await expect(title).toHaveText(getMonthTitle(now));

    // Moving forward for a full quarter requires fetching more meetings.
    for (let month = 1; month <= MONTHS_PER_REQUEST; month++) {
      await next.click();
      await expect(title).toHaveText(getMonthTitle(addMonths(now, month)));
    }
    await expect.poll(() => requestedMonths).toContain(getQuarterStart(addMonths(now, MONTHS_PER_REQUEST)));
    await expect(grid).toBeVisible();
  });

  test('Meeting documents can be opened', async ({ page }) => {
    await page.goto(PATH);
    const { title, grid, meetings, previous } = getCalendar(page);
    const links = meetings.getByRole('link');
    const now = new Date();
    await expect(title).toHaveText(getMonthTitle(now));
    await expect(grid).toBeVisible();

    // Meetings might not have documents yet, or there might be a holiday
    // season, so look for them from the previous months as well.
    for (let month = 1; month <= 12 && !(await links.count()); month++) {
      logger('No meeting documents found, moving to the previous month.');
      await previous.click();
      await expect(title).toHaveText(getMonthTitle(addMonths(now, -month)));
      await expect(grid).toBeVisible();
    }

    await expect(links.first(), 'Expected meeting documents within the past 12 months').toHaveAttribute('href', /.+/);
    const response = await page.goto((await links.first().getAttribute('href')) as string);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/\S/);
  });
});
