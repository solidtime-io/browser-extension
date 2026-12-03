import { computed, ref } from "vue";
import { useStorage } from "@vueuse/core";
import type { QueryClient } from "@tanstack/vue-query";

export const defaultEndpoint = "https://app.solidtime.io";
export const defaultClientId = "019b27e8-a52a-71d8-8d67-071cff97f315";

export const endpoint = useStorage("instance_endpoint", defaultEndpoint);
export const clientId = useStorage("instance_client_id", defaultClientId);

// Use chrome.storage for tokens (survives popup closing)
export const accessToken = ref("");
export const refreshToken = ref("");

// Load tokens from chrome.storage on init
async function loadTokens() {
  const result = await browser.storage.local.get<{
    access_token?: string;
    refresh_token?: string;
  }>([
    "access_token",
    "refresh_token",
  ]);
  accessToken.value = result.access_token || "";
  refreshToken.value = result.refresh_token || "";
}

// Watch for storage changes (from background script)
browser.storage.onChanged.addListener((changes, area) => {
  if (area === "local") {
    if (changes.access_token) {
      accessToken.value =
        (changes.access_token.newValue as string | undefined) ?? "";
    }
    if (changes.refresh_token) {
      refreshToken.value =
        (changes.refresh_token.newValue as string | undefined) ?? "";
    }
  }
});

// Initialize
loadTokens();

// Use browser.identity.getRedirectURL() which works for both Firefox and Chrome
export const getRedirectUrl = () => browser.identity.getRedirectURL();

export const isLoggedIn = computed(() => !!accessToken.value);

async function clearTokens() {
  accessToken.value = "";
  refreshToken.value = "";
  await browser.storage.local.remove(["access_token", "refresh_token"]);
}

interface ActiveRefresh {
  promise: Promise<void>;
  controller: AbortController;
}

let activeRefresh: ActiveRefresh | null = null;

function isActiveRefresh(controller: AbortController): boolean {
  return activeRefresh?.controller === controller;
}

export async function refreshAccessToken(): Promise<void> {
  if (activeRefresh) {
    return activeRefresh.promise;
  }

  const currentRefreshToken = refreshToken.value;
  if (!currentRefreshToken) {
    await clearTokens();
    throw new Error("No refresh token available - user logged out");
  }

  const controller = new AbortController();
  const pendingRefresh = (async () => {
    try {
      const response = await browser.runtime.sendMessage({
        type: "REFRESH_TOKEN",
        payload: {
          endpoint: endpoint.value,
          clientId: clientId.value,
          refreshToken: currentRefreshToken,
        },
      });

      if (controller.signal.aborted) {
        throw new DOMException("Token refresh was cancelled", "AbortError");
      }

      if (!response.success) {
        throw new Error(response.error || "Failed to refresh token");
      }

      await browser.storage.local.set({
        access_token: response.data.access_token,
        refresh_token: response.data.refresh_token,
      });

      accessToken.value = response.data.access_token;
      refreshToken.value = response.data.refresh_token;
    } catch (error) {
      // An aborted/superseded refresh must not clear a newer auth session
      if (!controller.signal.aborted && isActiveRefresh(controller)) {
        await clearTokens();
      }
      throw error;
    }
  })();

  activeRefresh = { promise: pendingRefresh, controller };
  try {
    await pendingRefresh;
  } finally {
    if (isActiveRefresh(controller)) {
      activeRefresh = null;
    }
  }
}

export async function startOAuthFlow(): Promise<void> {
  return new Promise((resolve, reject) => {
    browser.runtime.sendMessage(
      {
        type: "START_OAUTH_FLOW",
        payload: {
          endpoint: endpoint.value,
          clientId: clientId.value,
        },
      },
      (response) => {
        if (browser.runtime.lastError) {
          reject(new Error(browser.runtime.lastError.message));
          return;
        }

        if (!response.success) {
          reject(new Error(response.error || "OAuth failed"));
          return;
        }

        resolve();
      },
    );
  });
}

// localStorage of a content script belongs to the host page, so only
// extension pages (the popup) may reset the locally stored session state
function isExtensionPage() {
  return location.href.startsWith(browser.runtime.getURL("/"));
}

/**
 * Logs out and clears everything tied to the previous session, so a new
 * login (possibly on another instance) starts from a clean state.
 */
export async function logout(queryClient?: QueryClient) {
  activeRefresh?.controller.abort();
  activeRefresh = null;
  queryClient?.clear();

  if (isExtensionPage()) {
    useStorage("currentTimeEntry", null).value = null;
    useStorage("lastTimeEntry", null).value = null;
    useStorage("currentMembershipId", null).value = null;
  }

  await clearTokens();
  await browser.storage.local.remove([
    "current_organization_id",
    "currentMembershipId",
  ]);
}
