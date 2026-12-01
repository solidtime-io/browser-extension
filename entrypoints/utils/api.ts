import { createApiClient } from "@solidtime/api";
import { accessToken, endpoint, refreshAccessToken, refreshToken } from "./oauth";

export const apiClient = () => {
  const client = createApiClient(endpoint.value + "/api", {
    validate: "none",
  });

  const axiosInstance = client.axios;

  // A request that never settles would jam the serialized time-entry
  // mutation queue forever
  axiosInstance.defaults.timeout = 30000;

  // Read the token per request so a refreshed token is always used
  axiosInstance.interceptors.request.use((config) => {
    if (accessToken.value) {
      config.headers.Authorization = `Bearer ${accessToken.value}`;
    }
    return config;
  });

  // Refresh the access token once on a 401, if a refresh token exists
  axiosInstance.interceptors.response.use(
    (response) => response,
    async (error) => {
      const originalRequest = error.config;

      if (
        error.response?.status === 401 &&
        originalRequest &&
        !originalRequest._retry &&
        refreshToken.value
      ) {
        originalRequest._retry = true;

        await refreshAccessToken();
        originalRequest.headers = originalRequest.headers ?? {};
        originalRequest.headers.Authorization = `Bearer ${accessToken.value}`;
        return axiosInstance.request(originalRequest);
      }

      return Promise.reject(error);
    },
  );

  return client;
};
