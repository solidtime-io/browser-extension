import { defineConfig } from "wxt";

// A separate constant because WXT's manifest types don't include
// data_collection_permissions yet
const gecko = {
  id: "hello@solidtime.io",
  data_collection_permissions: {
    required: [
      "personallyIdentifyingInfo",
      "authenticationInfo",
      "websiteContent",
    ],
    optional: ["technicalAndInteraction"],
  },
};

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ["@wxt-dev/module-vue"],
  manifest: {
    permissions: ["storage", "identity"],
    host_permissions: ["<all_urls>"],
    name: "Solidtime",
    description:
      "Browser extension for Solidtime - the modern open-source time tracker",
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self'",
    },
    browser_specific_settings: { gecko },
  },
  // Load .output/chrome-mv3-dev once in your own Chrome, where you're logged in to
  // Linear, Jira and Plane; it reconnects to this fixed address and reloads on changes
  dev: {
    server: { host: "127.0.0.1", port: 3001 },
  },
  webExt: {
    disabled: true,
  },
});
