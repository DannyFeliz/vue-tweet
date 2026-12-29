import { test, expect, type Page, type Locator } from '@playwright/test';

/**
 * Hybrid strategy:
 * - Deterministic tests block all Twitter/X hosts so they never depend on live
 *   network: playground navigation, prop wiring, URL/ID validation, loading
 *   slot, and script-failure handling.
 * - A small set of live smoke tests verifies real embeds still work and that
 *   props (theme, conversation, lang, dnt) actually reach the Twitter widget
 *   via its iframe URL.
 */

const LIVE_TIMEOUT = 20000;

async function blockTwitterNetwork(page: Page) {
  for (const pattern of ['**://*.twitter.com/**', '**://*.x.com/**', '**://*.twimg.com/**']) {
    await page.route(pattern, (route) => route.abort());
  }
}

function card(page: Page, name: string): Locator {
  return page.locator(`.test-item:has(h3:text-is("${name}"))`);
}

/**
 * Average RGB channel of the rendered tweet's background, to assert the theme
 * visually took effect without depending on Twitter's exact palette.
 */
async function articleLuminance(item: Locator): Promise<number> {
  const bg = await item.frameLocator('iframe').locator('article').first().evaluate(
    (el) => getComputedStyle(el).backgroundColor
  );
  const [r, g, b] = (bg.match(/\d+/g) ?? []).map(Number);
  return (r + g + b) / 3;
}

test.describe('Playground navigation (no network)', () => {
  test.beforeEach(async ({ page }) => {
    await blockTwitterNetwork(page);
    await page.goto('/');
  });

  test('displays the header and all navigation items', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('Vue Tweet Component Playground');
    await expect(page.locator('header p')).toHaveText('Select a variation to test different props and features');

    const navItems = [
      'Themes', 'Alignment', 'Width', 'Cards', 'Conversation',
      'Languages', 'Dnt', 'TweetId', 'Slots', 'Callbacks', 'Errors', 'Combined'
    ];

    for (const item of navItems) {
      await expect(page.locator(`nav a:has-text("${item}")`)).toBeVisible();
    }
  });

  test('shows the themes variation by default', async ({ page }) => {
    await expect(page.locator('h2')).toHaveText('theme');
    await expect(page.locator('main p').first()).toContainText('Sets the color scheme of the embedded tweet.');
  });

  test('navigates between all variations and updates the URL hash', async ({ page }) => {
    const variations = [
      { name: 'Alignment', hash: '#alignment', title: 'align' },
      { name: 'Width', hash: '#width', title: 'width' },
      { name: 'Cards', hash: '#cards', title: 'cards' },
      { name: 'Conversation', hash: '#conversation', title: 'conversation' },
      { name: 'Languages', hash: '#languages', title: 'lang' },
      { name: 'Dnt', hash: '#dnt', title: 'dnt' },
      { name: 'TweetId', hash: '#tweetId', title: 'tweet-id' },
      { name: 'Slots', hash: '#slots', title: 'Slots' },
      { name: 'Callbacks', hash: '#callbacks', title: 'Events' },
      { name: 'Errors', hash: '#errors', title: 'Error handling' },
      { name: 'Combined', hash: '#combined', title: 'Combined props' },
      { name: 'Themes', hash: '#themes', title: 'theme' }
    ];

    for (const variation of variations) {
      await page.click(`nav a[href="${variation.hash}"]`);

      expect(page.url()).toContain(variation.hash);
      await expect(page.locator(`nav a[href="${variation.hash}"]`)).toHaveClass(/active/);
      await expect(page.locator('h2')).toHaveText(variation.title);
    }
  });

  test('displays each variation card with a copyable Vue snippet', async ({ page }) => {
    const defaultTweetUrl = 'https://x.com/vuejs/status/1753678159067881809';
    const variations: Record<string, Array<{ name: string; expected: string[] }>> = {
      themes: [
        { name: 'Light Theme', expected: [`tweet-url="${defaultTweetUrl}"`, 'theme="light"'] },
        { name: 'Dark Theme', expected: [`tweet-url="${defaultTweetUrl}"`, 'theme="dark"'] },
        { name: 'System Theme', expected: [`tweet-url="${defaultTweetUrl}"`, 'theme="system"'] },
      ],
      alignment: [
        { name: 'Left Aligned', expected: [`tweet-url="${defaultTweetUrl}"`, 'align="left"', ':width="300"'] },
        { name: 'Center Aligned', expected: [`tweet-url="${defaultTweetUrl}"`, 'align="center"', ':width="300"'] },
        { name: 'Right Aligned', expected: [`tweet-url="${defaultTweetUrl}"`, 'align="right"', ':width="300"'] },
        { name: 'No Alignment (undefined)', expected: [`tweet-url="${defaultTweetUrl}"`, ':width="300"'] },
      ],
      width: [
        { name: 'Auto Width', expected: [`tweet-url="${defaultTweetUrl}"`, 'width="auto"'] },
        { name: 'Minimum Width (250px)', expected: [`tweet-url="${defaultTweetUrl}"`, ':width="250"'] },
        { name: 'Medium Width (400px)', expected: [`tweet-url="${defaultTweetUrl}"`, ':width="400"'] },
        { name: 'Maximum Width (550px)', expected: [`tweet-url="${defaultTweetUrl}"`, ':width="550"'] },
      ],
      cards: [
        { name: 'Cards Visible', expected: ['cards="visible"', 'tweet-url="https://x.com/TheBabylonBee/status/1945287318044025338"'] },
        { name: 'Cards Hidden', expected: ['cards="hidden"', 'tweet-url="https://x.com/TheBabylonBee/status/1945287318044025338"'] },
      ],
      conversation: [
        { name: 'Show All Conversations', expected: [`tweet-url="${defaultTweetUrl}"`, 'conversation="all"'] },
        { name: 'Hide Conversations', expected: [`tweet-url="${defaultTweetUrl}"`, 'conversation="none"'] },
      ],
      languages: [
        { name: 'English', expected: [`tweet-url="${defaultTweetUrl}"`, 'lang="en"'] },
        { name: 'Spanish', expected: [`tweet-url="${defaultTweetUrl}"`, 'lang="es"'] },
      ],
      dnt: [
        { name: 'DNT Enabled', expected: [`tweet-url="${defaultTweetUrl}"`, ':dnt="true"'] },
      ],
      tweetId: [
        { name: 'Vue.js Tweet by ID', expected: ['tweet-id="1753678159067881809"'] },
        { name: 'BabylonBee Tweet by ID', expected: ['tweet-id="1945287318044025338"'] },
        { name: 'Tweet ID with Theme', expected: ['tweet-id="1753678159067881809"', 'theme="dark"'] },
        { name: 'Tweet ID with Alignment', expected: ['tweet-id="1945287318044025338"', 'align="center"'] },
      ],
      slots: [
        { name: 'Custom Loading Slot', expected: ['<script setup lang="ts">', 'const tweetRef =', 'ref="tweetRef"', '<template #loading>', '<template #error="{ error }">', 'tweetRef?.reload()'] },
        { name: 'Custom Error Slot (use invalid URL)', expected: ['<script setup lang="ts">', 'const tweetRef =', 'ref="tweetRef"', 'tweet-url="https://invalid-url"', '<template #error="{ error }">'] },
      ],
      callbacks: [
        { name: 'Success Callback', expected: ['<script setup lang="ts">', 'function onTweetLoaded', 'function onTweetError', `tweet-url="${defaultTweetUrl}"`, '@tweet-load-success="onTweetLoaded"', '@tweet-load-error="onTweetError"'] },
        { name: 'Error Callback (invalid URL)', expected: ['<script setup lang="ts">', 'const tweetRef =', 'function onTweetLoaded', 'function onTweetError', 'tweet-url="https://invalid-url"', '@tweet-load-success="onTweetLoaded"', '@tweet-load-error="onTweetError"', '<template #error="{ error }">'] },
      ],
      errors: [
        { name: 'Invalid URL', expected: ['<script setup lang="ts">', 'const tweetRef =', 'function onTweetError', 'tweet-url="https://invalid-url"', '@tweet-load-error="onTweetError"', '<template #error="{ error }">'] },
        { name: 'Both ID and URL', expected: ['<script setup lang="ts">', 'const tweetRef =', 'function onTweetError', 'tweet-id="1753678159067881809"', `tweet-url="${defaultTweetUrl}"`, '<template #error="{ error }">'] },
        { name: 'Non-numeric ID', expected: ['<script setup lang="ts">', 'const tweetRef =', 'function onTweetError', 'tweet-id="not-a-number"', '<template #error="{ error }">'] },
        { name: 'Deleted / Unavailable Tweet', expected: ['<script setup lang="ts">', 'const tweetRef =', 'function onTweetError', 'tweet-id="1756796936374378660"', '@tweet-load-error="onTweetError"', '<template #error="{ error }">'] },
        { name: 'URL with Query String', expected: ['<script setup lang="ts">', 'const tweetRef =', 'function onTweetError', `tweet-url="${defaultTweetUrl}?s=20&t=abc123"`, '<template #error="{ error }">'] },
      ],
      combined: [
        { name: 'Dark Theme + Right Aligned + 400px', expected: ['theme="dark"', 'align="right"', ':width="400"'] },
        { name: 'Light Theme + Center + Hidden Cards', expected: ['theme="light"', 'align="center"', 'cards="hidden"'] },
        { name: 'Dark + No Conversation + Spanish', expected: ['theme="dark"', 'conversation="none"', 'lang="es"'] },
        { name: 'Tweet ID + All Options Combined', expected: ['tweet-id="1753678159067881809"', 'theme="dark"', 'align="center"', ':width="450"', 'cards="visible"', 'conversation="all"', 'lang="en"'] },
      ],
    };

    for (const [hash, cards] of Object.entries(variations)) {
      await page.goto(`/#${hash}`);

      for (let i = 0; i < cards.length; i++) {
        const item = page.locator('.test-item').nth(i);
        await expect(item.locator('h3')).toHaveText(cards[i].name);
        await expect(item.locator('.copy-button')).toBeVisible();

        const snippet = item.locator('.code-snippet');
        await expect(snippet).toContainText('<VueTweet');
        for (const fragment of cards[i].expected) {
          await expect(snippet).toContainText(fragment);
        }

        expect(await snippet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      }
    }
  });
});

test.describe('Validation errors (no network)', () => {
  test.beforeEach(async ({ page }) => {
    await blockTwitterNetwork(page);
    await page.goto('/#errors');
  });

  test('shows a specific error message and emits tweet-load-error for each invalid input', async ({ page }) => {
    const cases = [
      { name: 'Invalid URL', message: 'Invalid tweet-url.' },
      { name: 'Both ID and URL', message: 'Cannot provide both tweet-id and tweet-url.' },
      { name: 'Non-numeric ID', message: 'Invalid tweet-id, please provide a valid numerical tweet-id.' },
    ];

    for (const { name, message } of cases) {
      const item = card(page, name);
      // The error slot proves hasError is set; the callback status proves the event was emitted
      await expect(item.locator('.custom-error')).toContainText(`❌ Custom Error Slot: ${message}`);
      await expect(item.locator('.callback-status')).toHaveText(`❌ Error: ${message}`);
    }
  });

  test('accepts a share URL with a query string', async ({ page }) => {
    // With the network blocked the only possible failure is the script load —
    // if URL parsing rejected the query string we'd see "Invalid tweet-url." instead.
    const item = card(page, 'URL with Query String');
    await expect(item.locator('.custom-error')).toContainText('Failed to load the Twitter widgets script.');
  });
});

test.describe('Loading and script-failure states (no network)', () => {
  test('shows the loading slot while the Twitter script is pending', async ({ page }) => {
    await blockTwitterNetwork(page);
    // Hold widgets.js open forever so the component stays in its loading state
    await page.route('**/widgets.js*', () => { /* never fulfill */ });

    // The held script request keeps the window 'load' event from firing,
    // so only wait for DOMContentLoaded
    await page.goto('/#slots', { waitUntil: 'domcontentloaded' });

    const loading = card(page, 'Custom Loading Slot').locator('.custom-loading');
    await expect(loading).toBeVisible();
    await expect(loading).toContainText('🔄 Custom Loading Slot...');
  });

  test('shows the error slot when the Twitter script fails to load', async ({ page }) => {
    await blockTwitterNetwork(page);
    await page.goto('/#slots');

    const item = card(page, 'Custom Loading Slot');
    await expect(item.locator('.custom-error')).toContainText('Failed to load the Twitter widgets script.');
  });

  test('reload() retries after a script failure and recovers when the script becomes available', async ({ page }) => {
    await blockTwitterNetwork(page);
    await page.goto('/#slots');

    const item = card(page, 'Custom Loading Slot');
    await expect(item.locator('.custom-error')).toContainText('Failed to load the Twitter widgets script.');

    let markScriptRequested!: () => void;
    const scriptRequested = new Promise<void>((resolve) => {
      markScriptRequested = resolve;
    });
    let fulfillScript!: () => void;
    const scriptGate = new Promise<void>((resolve) => {
      fulfillScript = resolve;
    });

    await page.route('**/widgets.js*', async (route) => {
      markScriptRequested();
      await scriptGate;
      await route.fulfill({
        contentType: 'application/javascript',
        body: `
          window.twttr = {
            ready: () => Promise.resolve({
              widgets: {
                createTweet: (_id, container) => {
                  const el = document.createElement('div');
                  el.className = 'mock-tweet';
                  el.textContent = 'Mock tweet';
                  container.appendChild(el);
                  return Promise.resolve(el);
                }
              }
            })
          };
        `,
      });
    });

    await item.locator('.retry-button').click();
    await expect(item.locator('.custom-error')).toBeHidden();
    await expect(item.locator('.custom-loading')).toBeVisible();

    await scriptRequested;
    fulfillScript();

    await expect(item.locator('.mock-tweet')).toBeVisible();
    await expect(item.locator('.custom-loading')).toBeHidden();
  });

  test('reload() recovers after a script-load timeout', async ({ page }) => {
    await page.clock.install();
    await blockTwitterNetwork(page);

    let attempts = 0;
    await page.route('**/widgets.js*', async (route) => {
      attempts++;
      if (attempts === 1) {
        // Hold the first request open so it times out
        return;
      }

      expect(route.request().url()).toContain('?retry=1');
      await route.fulfill({
        contentType: 'application/javascript',
        body: `
          window.twttr = {
            ready: () => Promise.resolve({
              widgets: {
                createTweet: (_id, container) => {
                  const el = document.createElement('div');
                  el.className = 'mock-tweet';
                  el.textContent = 'Mock tweet';
                  container.appendChild(el);
                  return Promise.resolve(el);
                }
              }
            })
          };
        `,
      });
    });

    await page.goto('/#slots', { waitUntil: 'domcontentloaded' });

    const item = card(page, 'Custom Loading Slot');
    await expect(item.locator('.custom-loading')).toBeVisible();

    await page.clock.fastForward(30_100);
    await expect(item.locator('.custom-error')).toContainText('Failed to load the Twitter widgets script.');

    await item.locator('.retry-button').click();

    await expect(item.locator('.mock-tweet')).toBeVisible();
    await expect(item.locator('.custom-loading')).toBeHidden();
    expect(attempts).toBe(2);
  });

  test('detects tombstone tweets whose createTweet promise never settles', async ({ page }) => {
    await blockTwitterNetwork(page);
    await page.route('**/widgets.js*', async (route) => {
      await route.fulfill({
        contentType: 'application/javascript',
        body: `
          window.twttr = {
            ready: () => Promise.resolve({
              widgets: {
                createTweet: (tweetId, container) => {
                  const wrapper = document.createElement('div');
                  wrapper.className = 'twitter-tweet twitter-tweet-rendered';
                  const iframe = document.createElement('iframe');
                  if (tweetId === '1756796936374378660') {
                    // Simulate Twitter's TweetTombstone bug: posts results + resize, never rendered
                    iframe.srcdoc = '<script>' +
                      'parent.postMessage({ "twttr.embed": { method: "twttr.private.results" } }, "*");' +
                      'parent.postMessage({ "twttr.embed": { method: "twttr.private.resize", params: [{ height: 76 }] } }, "*");' +
                      '</' + 'script>';
                    wrapper.appendChild(iframe);
                    container.appendChild(wrapper);
                    return new Promise(() => {});
                  }
                  // Healthy tweet: posts results + resize + rendered, and another resize before resolving
                  iframe.srcdoc = '<script>' +
                    'parent.postMessage({ "twttr.embed": { method: "twttr.private.results" } }, "*");' +
                    'parent.postMessage({ "twttr.embed": { method: "twttr.private.resize", params: [{ height: 400 }] } }, "*");' +
                    'parent.postMessage({ "twttr.embed": { method: "twttr.private.rendered" } }, "*");' +
                    'parent.postMessage({ "twttr.embed": { method: "twttr.private.resize", params: [{ height: 450 }] } }, "*");' +
                    '</' + 'script>';
                  wrapper.appendChild(iframe);
                  container.appendChild(wrapper);
                  return new Promise((resolve) => setTimeout(() => resolve(wrapper), 1200));
                }
              }
            })
          };
        `,
      });
    });

    await page.goto('/#errors');

    const tombstone = card(page, 'Deleted / Unavailable Tweet');
    await expect(tombstone.locator('.custom-error')).toContainText('Tweet is unavailable or has been deleted.');
    await expect(tombstone.locator('.callback-status')).toHaveText('❌ Error: Tweet is unavailable or has been deleted.');
    await expect(tombstone.locator('.custom-loading')).toBeHidden();
    await expect(tombstone.locator('iframe')).toHaveCount(0);

    // Ensure a healthy tweet that posts `rendered` does not falsely trigger tombstone detection
    const healthy = card(page, 'URL with Query String');
    await expect(healthy.locator('.callback-status')).toHaveText('✅ Loaded');
    await expect(healthy.locator('.custom-error')).toBeHidden();
    await expect(healthy.locator('iframe')).toHaveCount(1);
  });
});

test.describe('Live Twitter embeds (network)', () => {
  test('renders a tweet and fires tweet-load-success', async ({ page }) => {
    await page.goto('/#callbacks');

    const item = card(page, 'Success Callback');
    await expect(item.locator('.callback-status')).toHaveText('✅ Loaded', { timeout: LIVE_TIMEOUT });
    await expect(item.frameLocator('iframe').locator('article').first()).toBeVisible({ timeout: LIVE_TIMEOUT });
    // dnt defaults to false; asserted here because no embed on this page enables
    // DNT (widgets.js applies DNT page-globally once one embed opts in)
    await expect(item.locator('iframe')).toHaveAttribute('src', /dnt=false/);
  });

  test('applies light, dark, and system themes', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/#themes');

    await expect(card(page, 'Light Theme').locator('iframe')).toHaveAttribute('src', /theme=light/, { timeout: LIVE_TIMEOUT });
    await expect(card(page, 'Dark Theme').locator('iframe')).toHaveAttribute('src', /theme=dark/, { timeout: LIVE_TIMEOUT });
    await expect(card(page, 'System Theme').locator('iframe')).toHaveAttribute('src', /theme=dark/, { timeout: LIVE_TIMEOUT });

    // The theme visibly affects the rendered tweet, not just the embed URL
    expect(await articleLuminance(card(page, 'Dark Theme'))).toBeLessThan(100);
    expect(await articleLuminance(card(page, 'Light Theme'))).toBeGreaterThan(200);

    // Flipping the OS color scheme re-renders only the system-theme tweet
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(card(page, 'System Theme').locator('iframe')).toHaveAttribute('src', /theme=light/, { timeout: LIVE_TIMEOUT });
    await expect(card(page, 'Dark Theme').locator('iframe')).toHaveAttribute('src', /theme=dark/);
  });

  test('passes the conversation option to the embed', async ({ page }) => {
    await page.goto('/#conversation');

    await expect(card(page, 'Show All Conversations').locator('iframe')).toHaveAttribute('src', /hideThread=false/, { timeout: LIVE_TIMEOUT });
    await expect(card(page, 'Hide Conversations').locator('iframe')).toHaveAttribute('src', /hideThread=true/, { timeout: LIVE_TIMEOUT });
  });

  test('passes the language option to the embed', async ({ page }) => {
    await page.goto('/#languages');

    await expect(card(page, 'English').locator('iframe')).toHaveAttribute('src', /lang=en/, { timeout: LIVE_TIMEOUT });
    await expect(card(page, 'Spanish').locator('iframe')).toHaveAttribute('src', /lang=es/, { timeout: LIVE_TIMEOUT });

    // The embed document is actually localized (we assert the document language,
    // not Twitter's translated copy, which can change)
    await expect(card(page, 'English').frameLocator('iframe').locator('html')).toHaveAttribute('lang', 'en', { timeout: LIVE_TIMEOUT });
    await expect(card(page, 'Spanish').frameLocator('iframe').locator('html')).toHaveAttribute('lang', 'es', { timeout: LIVE_TIMEOUT });
  });

  test('shows or hides the link-preview card', async ({ page }) => {
    await page.goto('/#cards');

    const visible = card(page, 'Cards Visible');
    const hidden = card(page, 'Cards Hidden');
    await expect(visible.locator('iframe')).toHaveAttribute('src', /hideCard=false/, { timeout: LIVE_TIMEOUT });
    await expect(hidden.locator('iframe')).toHaveAttribute('src', /hideCard=true/, { timeout: LIVE_TIMEOUT });

    // Same tweet rendered twice: the link-preview card adds an extra image
    await expect(visible.frameLocator('iframe').locator('article').first()).toBeVisible({ timeout: LIVE_TIMEOUT });
    await expect(hidden.frameLocator('iframe').locator('article').first()).toBeVisible({ timeout: LIVE_TIMEOUT });
    await expect
      .poll(async () => {
        const visibleImages = await visible.frameLocator('iframe').locator('img').count();
        const hiddenImages = await hidden.frameLocator('iframe').locator('img').count();
        return visibleImages - hiddenImages;
      }, { timeout: LIVE_TIMEOUT })
      .toBeGreaterThan(0);
  });

  test('applies the requested width to the embed', async ({ page }) => {
    await page.goto('/#width');

    const iframe = card(page, 'Minimum Width (250px)').locator('iframe');
    await expect(iframe).toBeVisible({ timeout: LIVE_TIMEOUT });
    await expect.poll(async () => (await iframe.boundingBox())?.width, { timeout: LIVE_TIMEOUT }).toBe(250);
  });

  test('passes the dnt option to the embed', async ({ page }) => {
    await page.goto('/#dnt');

    await expect(card(page, 'DNT Enabled').locator('iframe')).toHaveAttribute('src', /dnt=true/, { timeout: LIVE_TIMEOUT });
  });

  test('renders a tweet from a share URL with a query string', async ({ page }) => {
    await page.goto('/#errors');

    const item = card(page, 'URL with Query String');
    await expect(item.frameLocator('iframe').locator('article').first()).toBeVisible({ timeout: LIVE_TIMEOUT });
    await expect(item.locator('.callback-status')).toHaveText('✅ Loaded', { timeout: LIVE_TIMEOUT });
  });

  test('detects a live tombstone tweet and emits tweet-load-error', async ({ page }) => {
    await page.goto('/#errors');

    const item = card(page, 'Deleted / Unavailable Tweet');
    await expect(item.locator('.custom-error')).toContainText('Tweet is unavailable or has been deleted.', { timeout: LIVE_TIMEOUT });
    await expect(item.locator('.callback-status')).toHaveText('❌ Error: Tweet is unavailable or has been deleted.', { timeout: LIVE_TIMEOUT });
    await expect(item.locator('.custom-loading')).toBeHidden();
    await expect(item.locator('iframe')).toHaveCount(0);
  });

  test('renders a tweet with combined props', async ({ page }) => {
    await page.goto('/#combined');

    const item = card(page, 'Dark Theme + Right Aligned + 400px');
    await expect(item.locator('iframe')).toHaveAttribute('src', /theme=dark/, { timeout: LIVE_TIMEOUT });
    await expect(item.frameLocator('iframe').locator('article').first()).toBeVisible({ timeout: LIVE_TIMEOUT });
  });
});
