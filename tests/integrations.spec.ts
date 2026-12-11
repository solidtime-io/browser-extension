import {
  test as base,
  chromium,
  expect,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";

const extensionPath = path.resolve(import.meta.dirname, "../.output/chrome-mv3");
const fixture = (name: string) =>
  readFileSync(path.resolve(import.meta.dirname, "fixtures", name), "utf8");

// Only used inside the extension's service worker
declare const chrome: {
  storage: {
    local: {
      set(items: Record<string, string>): Promise<void>;
      get(key: string): Promise<Record<string, string>>;
      remove(keys: string[]): Promise<void>;
    };
  };
  scripting: {
    getRegisteredContentScripts(): Promise<{ id: string; matches?: string[] }[]>;
  };
};

// A Plane the extension only knows about through its settings
const SELF_HOSTED_PLANE = "http://plane.acme.test:8088";

const ORGANIZATION_ID = "9c4b4b5e-3f2a-4d7e-9a51-1d7c0f3e6a01";
const MEMBER_ID = "2f6f8a3c-5b1d-4e9a-8c7e-6a4b3d2c1e02";
const API = "https://app.solidtime.io/api/v1";
const API_LATENCY_MS = 100;

const FIRST = { id: "ENG-123", title: "Fix login redirect loop" };
const SECOND = { id: "ENG-456", title: "Add dark mode to settings" };

interface Integration {
  name: string;
  fixture: string;
  url: (issue: typeof FIRST) => string;
  urlPattern: string;
  button: string;
  // Jira and Plane render a second button when it's clicked, see the test below
  knownDuplicateBug: boolean;
  // Set when the integration no longer finds its place on the real page
  knownBrokenBug?: string;
  // The element the button has to end up in, and what it should come right after
  expectPlacement: (page: Page) => Promise<void>;
}

const planePlacement = async (page: Page) => {
  const toolbar = page.getByRole("toolbar", { name: "Actions" });
  await expect(toolbar.locator("#solidtime-plane-tracking-btn")).toHaveCount(1);
  // In its own group at the end of the toolbar
  await expect(
    toolbar.locator("> [role=group]:last-child #solidtime-plane-tracking-btn"),
  ).toHaveCount(1);
};

const integrations: Integration[] = [
  {
    name: "Linear",
    fixture: "linear-issue.html",
    url: (issue) =>
      `https://linear.app/acme/issue/${issue.id}/${issue.title.toLowerCase().replaceAll(" ", "-")}`,
    urlPattern: "https://linear.app/**",
    button: "#solidtime-start-tracking-btn",
    knownDuplicateBug: false,
    expectPlacement: async (page) => {
      const section = page.locator("#solidtime-time-tracking-section");
      await expect(section).toHaveCount(1);
      await expect(section.locator("xpath=..")).toContainText("Labels");
      await expect(
        section.locator("xpath=preceding-sibling::*[1]//h3").first(),
      ).toHaveText("Project");
    },
  },
  {
    name: "Jira",
    fixture: "jira-issue.html",
    url: (issue) => `https://acme.atlassian.net/browse/${issue.id}`,
    urlPattern: "https://acme.atlassian.net/**",
    button: "#solidtime-jira-tracking-btn",
    knownDuplicateBug: true,
    expectPlacement: async (page) => {
      const wrapper = page.locator("#solidtime-jira-button-wrapper");
      await expect(wrapper).toHaveCount(1);
      await expect(wrapper.locator("xpath=..")).toHaveAttribute(
        "data-testid",
        "issue.views.issue-base.foundation.status.actions-wrapper",
      );
      await expect(wrapper.locator("xpath=preceding-sibling::*[1]")).toContainText(
        "Automation",
      );
    },
  },
  {
    name: "Plane",
    fixture: "plane-issue.html",
    url: (issue) => `https://app.plane.so/acme/browse/${issue.id}/`,
    urlPattern: "https://app.plane.so/**",
    button: "#solidtime-plane-tracking-btn",
    knownDuplicateBug: true,
    expectPlacement: planePlacement,
  },
  {
    name: "Plane (self-hosted)",
    fixture: "plane-issue.html",
    url: (issue) => `${SELF_HOSTED_PLANE}/acme/browse/${issue.id}/`,
    urlPattern: `${SELF_HOSTED_PLANE}/**`,
    button: "#solidtime-plane-tracking-btn",
    knownDuplicateBug: true,
    expectPlacement: planePlacement,
  },
];

/** The fixture page for an issue, with the fixture's ID and title swapped in */
function issuePage(integration: Integration, issue: typeof FIRST) {
  return fixture(integration.fixture)
    .replaceAll(FIRST.id, issue.id)
    .replaceAll(FIRST.title, issue.title);
}

/** A fake solidtime API that keeps a single active time entry in memory */
class FakeSolidtime {
  active: Record<string, unknown> | null = null;
  created: Record<string, any>[] = [];
  updated: Record<string, any>[] = [];

  async install(context: BrowserContext) {
    await context.route(`${API}/**`, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const headers = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      };
      const json = (status: number, body: unknown) =>
        route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(body) });

      // Real requests take a while, which matters for the button's re-render
      await new Promise((resolve) => setTimeout(resolve, API_LATENCY_MS));

      if (request.method() === "OPTIONS") {
        return route.fulfill({ status: 204, headers });
      }
      if (request.headers()["authorization"] !== "Bearer test-access-token") {
        return json(401, { message: "Unauthenticated." });
      }
      if (url.pathname === "/api/v1/users/me/time-entries/active") {
        return this.active
          ? json(200, { data: this.active })
          : json(404, { message: "No active time entry" });
      }
      const entries = `/api/v1/organizations/${ORGANIZATION_ID}/time-entries`;
      if (url.pathname === entries && request.method() === "POST") {
        const body = request.postDataJSON();
        this.created.push(body);
        this.active = {
          id: `entry-${this.created.length}`,
          organization_id: ORGANIZATION_ID,
          user_id: "user-1",
          project_id: null,
          task_id: null,
          tags: [],
          end: null,
          duration: null,
          ...body,
        };
        return json(201, { data: this.active });
      }
      if (url.pathname.startsWith(`${entries}/`) && request.method() === "PUT") {
        const body = request.postDataJSON();
        this.updated.push({ id: url.pathname.split("/").pop(), ...body });
        const entry = { ...this.active, ...body };
        this.active = null;
        return json(200, { data: entry });
      }
      return json(404, { message: `Not mocked: ${request.method()} ${url.pathname}` });
    });
  }
}

const test = base.extend<{ context: BrowserContext; api: FakeSolidtime }>({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext("", {
      // The new headless mode supports extensions
      channel: "chromium",
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
      ],
    });
    let [worker] = context.serviceWorkers();
    worker ??= await context.waitForEvent("serviceworker");
    await worker.evaluate(
      ([organizationId, memberId, planeUrl]) =>
        chrome.storage.local.set({
          access_token: "test-access-token",
          refresh_token: "",
          current_organization_id: organizationId,
          currentMembershipId: memberId,
          self_hosted_plane_url: planeUrl,
        }),
      [ORGANIZATION_ID, MEMBER_ID, SELF_HOSTED_PLANE],
    );
    // The background script registers the content script for that address
    await expect
      .poll(() =>
        worker.evaluate(async () =>
          (await chrome.scripting.getRegisteredContentScripts()).map((script) => script.id),
        ),
      )
      .toEqual(["solidtime-self-hosted-plane"]);
    await use(context);
    await context.close();
  },
  api: async ({ context }, use) => {
    const api = new FakeSolidtime();
    await api.install(context);
    await use(api);
  },
});

test("ignores other ports on the self-hosted Plane host", async ({ context, api }) => {
  // The match pattern can't carry the port, so the content script checks it
  const otherApp = "http://plane.acme.test:3000";
  await context.route(`${otherApp}/**`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: fixture("plane-issue.html"),
    }),
  );
  const page = await context.newPage();
  await page.goto(`${otherApp}/acme/browse/${FIRST.id}/`);
  await expect(page.getByRole("toolbar", { name: "Actions" })).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(page.locator("#solidtime-plane-tracking-btn")).toHaveCount(0);
});

test("saves the self-hosted Plane URL from the instance settings", async ({ context }) => {
  const [worker] = context.serviceWorkers();
  // Logged out, the popup only shows the login screen with its settings link
  await worker.evaluate(() => chrome.storage.local.remove(["access_token"]));
  const page = await context.newPage();
  await page.goto(new URL("/popup.html", worker.url()).href);
  await page.getByRole("button", { name: "Instance Settings" }).click();

  const field = page.getByLabel("Self-hosted Plane URL (optional)");
  await expect(field).toHaveValue(SELF_HOSTED_PLANE);

  // Without a scheme the origin can't be known
  await field.fill("plane.other.test:9000");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toContainText("http:// or https://");

  await field.fill("http://plane.other.test:9000/acme/projects/");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Instance Settings" })).toBeHidden();

  expect(
    await worker.evaluate(() => chrome.storage.local.get("self_hosted_plane_url")),
  ).toEqual({ self_hosted_plane_url: "http://plane.other.test:9000" });
  await expect
    .poll(() =>
      worker.evaluate(async () =>
        (await chrome.scripting.getRegisteredContentScripts()).map((script) => script.matches),
      ),
    )
    .toEqual([["*://plane.other.test/*"]]);
});

for (const integration of integrations) {
  test.describe(integration.name, () => {
    let page: Page;
    let dialogs: string[];

    // Depends on api so the fake solidtime API is in place before the page loads
    test.beforeEach(async ({ context, api }) => {
      test.fail(!!integration.knownBrokenBug, integration.knownBrokenBug);
      await context.route(integration.urlPattern, (route) =>
        route.fulfill({
          contentType: "text/html",
          body: issuePage(integration, FIRST),
        }),
      );
      page = await context.newPage();
      // The integrations alert() on errors, e.g. a failed API request
      dialogs = [];
      page.on("dialog", (dialog) => {
        dialogs.push(dialog.message());
        void dialog.dismiss();
      });
      await page.goto(integration.url(FIRST));
      await expect(page.locator(integration.button)).toHaveText(/Start/);
    });

    test.afterEach(() => {
      expect(dialogs).toEqual([]);
    });

    test("shows the tracking button once, in the expected place", async () => {
      await integration.expectPlacement(page);
    });

    test("starts and stops a time entry for the issue", async ({ api }) => {
      // first(): see the duplicate button test below
      const button = page.locator(integration.button).first();
      const description = `${FIRST.id} ${FIRST.title}`;

      await button.click();
      await expect(button).toHaveText(/Stop/);
      expect(api.created).toEqual([
        {
          member_id: MEMBER_ID,
          description,
          start: expect.any(String),
          billable: false,
        },
      ]);

      await button.click();
      await expect(button).toHaveText(/Start/);
      // [0]: the duplicate button bug can send the stop request twice
      expect(api.updated[0]).toMatchObject({ id: "entry-1", description, end: expect.any(String) });
      expect(api.active).toBeNull();
    });

    test("keeps a single button while starting and stopping", async () => {
      test.fail(
        integration.knownDuplicateBug,
        "Clicking re-renders the button after an await, and the re-inject observer adds a second one meanwhile (solidtime-io/browser-extension#7)",
      );
      const buttons = page.locator(integration.button);

      await buttons.first().click();
      await expect(buttons.first()).toHaveText(/Stop/);
      await expect(buttons).toHaveCount(1);

      await buttons.first().click();
      await expect(buttons.first()).toHaveText(/Start/);
      await expect(buttons).toHaveCount(1);
    });

    test("updates the button when navigating to another issue", async ({ api }) => {
      // Simulate the app's client-side routing: new URL, then the new issue view
      await page.evaluate(
        ([url, html]) => {
          history.pushState({}, "", url);
          const doc = new DOMParser().parseFromString(html, "text/html");
          document.getElementById("root")!.replaceWith(doc.getElementById("root")!);
        },
        [integration.url(SECOND), issuePage(integration, SECOND)],
      );

      await expect(page.getByText(SECOND.title).first()).toBeAttached();
      await integration.expectPlacement(page);

      const button = page.locator(integration.button).first();
      await button.click();
      await expect(button).toHaveText(/Stop/);
      expect(api.created.map((entry) => entry.description)).toEqual([
        `${SECOND.id} ${SECOND.title}`,
      ]);
    });
  });
}
