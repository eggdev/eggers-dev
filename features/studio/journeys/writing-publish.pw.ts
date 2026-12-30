/**
 * writing-publish: The owner drafts, previews, publishes, and unpublishes an article.
 * State: retained
 * Contract: writing/save-post, writing/publish-post, writing/unpublish-post
 * Actor and platform: the dev owner in Studio and a visitor in a fresh browser context, web
 * Entry: /studio/writing via the Studio navigation
 * Prerequisites: local API and web workers. The model can be off.
 * Isolation and cleanup: isolated development organization and a closed visitor context.
 * Budget: 60 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Save a draft in Studio | The draft can be reopened, and its public URL returns 404 | form and unauthenticated HTTP assertions |
 * | Publish with search settings | Homepage, archive, article and sitemap expose the public post | browser navigation and SSR metadata assertions |
 * | Unpublish the post | The URL returns 404 and the home link and sitemap entry disappear | public HTTP and HTML assertions |
 *
 * Failure condition: a draft is publicly readable, published content is missing, or stale public content survives unpublishing.
 * Driver: `mise exec -- bun run journey writing-publish`
 * Evidence: article and editor screenshots attached to the journey.
 */
import { expect } from '@playwright/test';
import { accessible } from '@repo/journeys/testing/a11y';
import { ownOrganization } from '@repo/journeys/testing/organization';
import { test } from '@repo/journeys/testing/test';
import * as Visual from '@repo/journeys/testing/visual';

const title = 'How I made a small queue easier to run';
const summary = 'A few decisions that made unattended work easier to understand.';
const slug = 'a-small-queue';
const searchTitle = 'Running a small queue';
const body =
  'I started with a **short receipt**.\n\n## What I measured\n\n- Retry delay\n- Queue depth';

test('a Studio draft appears publicly only while published', async ({ page, browser, baseURL }) => {
  const org = await ownOrganization(page.context(), baseURL);
  const visitor = await browser.newContext({
    ...(baseURL ? { baseURL } : {}),
    viewport: page.viewportSize(),
  });
  await ownOrganization(visitor, baseURL, org);
  try {
    const publicHome = await visitor.newPage();
    await page.goto('/studio/profile');
    const field = (name: string) =>
      page.getByLabel(name, { exact: true }).filter({ visible: true });
    await field('Name').fill('Casey Reed');
    await field('Headline').click();
    await expect(
      page.getByText('All changes saved', { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    const writingTab = page
      .getByRole('navigation')
      .getByRole('link', { name: 'Writing', exact: true });
    await writingTab.click();
    await expect(page).toHaveURL(/\/studio\/writing$/u);
    await expect(writingTab).toHaveAttribute('aria-current', 'page');
    const companiesLabel = page
      .getByRole('link', { name: 'Companies', exact: true })
      .getByText('Companies');
    expect(await companiesLabel.evaluate((label) => label.scrollWidth <= label.clientWidth)).toBe(
      true,
    );
    await page.getByRole('link', { name: 'New post', exact: true }).click();
    await field('Title').fill(title);
    await field('Summary').fill(summary);
    await field('Body (Markdown)').fill(body);
    await page.getByRole('button', { name: 'Search and sharing', exact: true }).click();
    await field('Post URL').fill(slug);
    await field('Search title').fill(searchTitle);
    await field('Search description').fill(summary);
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page).toHaveURL(/\/studio\/writing\/[a-z\d-]{20,}$/u);
    await expect(field('Title')).toHaveValue(title);
    await page.getByRole('button', { name: 'Preview post', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'What I measured' })).toBeVisible();
    await page.getByRole('button', { name: 'Edit post', exact: true }).click();
    await accessible(page, 'Studio post editor');
    await Visual.snap(page, 'writing-studio-editor');

    const draftPath = new URL(page.url()).pathname;
    const bookmark = await page.request.get(
      draftPath.replace('/studio/writing/', '/studio/profile/writing/'),
      { maxRedirects: 0 },
    );
    expect(bookmark.status()).toBe(308);
    expect(bookmark.headers()['location']).toBe(draftPath);

    const articlePath = `/writing/${slug}`;
    const privateArticle = await visitor.request.get(articlePath);
    const beforePublish = await visitor.request.get('/sitemap.xml');
    expect(privateArticle.status()).toBe(404);
    expect(await beforePublish.text()).not.toContain(articlePath);

    await page.getByRole('button', { name: 'Publish post', exact: true }).click();
    const liveLink = page.getByRole('link', { name: 'View published post' });
    await expect(liveLink).toBeVisible();
    await publicHome.goto('/');
    const menu = publicHome.locator('summary').filter({ hasText: 'Writing menu' });
    if (await menu.isVisible()) {
      await menu.click();
    }
    await expect(publicHome.getByRole('link', { name: 'All writing', exact: true })).toBeVisible();
    await accessible(publicHome, 'homepage Writing navigation');
    await Visual.snap(publicHome, 'writing-public-home');
    const viewport = publicHome.viewportSize();
    const rail = publicHome.getByRole('complementary').filter({ hasText: 'All writing' });
    if (viewport) {
      await publicHome.setViewportSize({ width: viewport.width, height: 128 });
      if (await rail.isVisible()) {
        const main = publicHome.getByRole('main');
        await rail.evaluate((node) => node.scrollTo(0, node.scrollHeight));
        const railPosition = await rail.evaluate((node) => node.scrollTop);
        expect(railPosition).toBeGreaterThan(0);
        expect(await main.evaluate((node) => node.scrollTop)).toBe(0);
        await main.press('PageDown');
        await expect.poll(() => main.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
        expect(await rail.evaluate((node) => node.scrollTop)).toBe(railPosition);
        await accessible(publicHome, 'short desktop Writing navigation');
      } else {
        const archiveLink = publicHome.getByRole('link', { name: 'All writing', exact: true });
        await archiveLink.scrollIntoViewIfNeeded();
        await expect(archiveLink).toBeInViewport({ ratio: 1 });
      }
      expect(await publicHome.evaluate(() => document.documentElement.scrollHeight)).toBe(128);
      await publicHome.setViewportSize(viewport);
    }
    await publicHome.getByRole('link', { name: title, exact: true }).click();
    await expect(publicHome).toHaveURL(new RegExp(`${articlePath}$`, 'u'));
    await expect(publicHome).toHaveTitle(searchTitle);
    await expect(publicHome.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      summary,
    );
    await expect(publicHome.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expect(publicHome.getByText('short receipt', { exact: true })).toBeVisible();
    await accessible(publicHome, 'public article');
    await Visual.snap(publicHome, 'writing-public-article', {
      style: 'time { visibility: hidden; }',
    });
    const publishedSitemap = await visitor.request.get('/sitemap.xml');
    expect(await publishedSitemap.text()).toContain(articlePath);
    await publicHome.goto('/writing');
    await expect(publicHome.getByRole('link', { name: title, exact: true })).toBeVisible();

    // Finish the visitor accessibility checks before opening and closing the WebKit popup.
    const [openedArticle] = await Promise.all([page.waitForEvent('popup'), liveLink.click()]);
    await expect(openedArticle.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await openedArticle.close();

    await page.getByRole('button', { name: 'Unpublish post', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Publish post', exact: true })).toBeEnabled();
    const removedArticle = await visitor.request.get(articlePath);
    const removedSitemap = await visitor.request.get('/sitemap.xml');
    const updatedHome = await visitor.request.get('/');
    expect(removedArticle.status()).toBe(404);
    expect(await removedSitemap.text()).not.toContain(articlePath);
    expect(await updatedHome.text()).not.toContain(title);
  } finally {
    await visitor.close();
  }
});
