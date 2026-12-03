import { createApiClient } from "@solidtime/api";
import { withAuthentication } from "@solidtime/composables";
import {
  accessToken,
  endpoint,
  refreshAccessToken,
  refreshToken,
} from "./oauth";

export const apiClient = () =>
  withAuthentication(
    createApiClient(endpoint.value + "/api", { validate: "none" }),
    {
      getAccessToken: () => accessToken.value,
      // Only refresh when there is a refresh token to use
      canRefresh: () => !!refreshToken.value,
      refreshAccessToken,
    },
  );

export function getCurrentTimeEntry() {
  return apiClient().getMyActiveTimeEntry({});
}
