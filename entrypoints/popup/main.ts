import { createApp } from "vue";
import "./style.css";
import App from "./App.vue";
import { VueQueryPlugin } from "@tanstack/vue-query";
import { isAxiosError } from "axios";
import { SolidtimeComposables } from "@solidtime/composables";
import { apiClient } from "../utils/api";
import {
  currentMembershipId,
  currentOrganizationId,
  selectOrganization,
} from "../utils/myMemberships";

const MAX_RETRIES = 6;
const HTTP_STATUS_TO_NOT_RETRY = [400, 401, 403, 404];

const app = createApp(App);

app.use(VueQueryPlugin, {
  queryClientConfig: {
    defaultOptions: {
      queries: {
        staleTime: 1000 * 60 * 5, // 5 minutes
        gcTime: 1000 * 60 * 60, // 1 hour
        // Retry network/server errors, but not client errors like
        // "no active time entry" (404) that will not change on retry
        retry: (failureCount, error) => {
          if (failureCount > MAX_RETRIES) {
            return false;
          }
          if (
            isAxiosError(error) &&
            HTTP_STATUS_TO_NOT_RETRY.includes(error.response?.status ?? 0)
          ) {
            return false;
          }
          return true;
        },
      },
    },
  },
});

app.use(SolidtimeComposables, {
  apiClient,
  currentOrganizationId,
  currentMembershipId,
  selectOrganization,
});

app.mount("#app");
