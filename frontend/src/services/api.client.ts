import axios from 'axios';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '/api').replace(/\/+$/, '');

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
});

const isAdminPortal = import.meta.env.MODE === 'admin';

apiClient.interceptors.request.use((config) => {
  const correlationId = `client-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  config.headers['X-Correlation-ID'] = correlationId;

  if (isAdminPortal) {
    const adminToken = localStorage.getItem('token');
    if (adminToken) {
      config.headers['Authorization'] = `Bearer ${adminToken}`;
    }
  } else {
    const userToken = localStorage.getItem('user_token');
    if (userToken) {
      config.headers['Authorization'] = `Bearer ${userToken}`;
    }
  }

  return config;
});

// Response Interceptor for Automatic Silent Token Refresh
let isRefreshing = false;
let failedQueue: Array<{ resolve: (value?: any) => void; reject: (reason?: any) => void }> = [];

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach((promise) => {
    if (error) {
      promise.reject(error);
    } else {
      promise.resolve(token);
    }
  });
  failedQueue = [];
};

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    const errMsg = String(error.response?.data?.error || error.response?.data?.message || '').toLowerCase();
    const isAdminTokenError =
      isAdminPortal &&
      !originalRequest._retry &&
      !originalRequest.url?.includes('/auth/login') &&
      !originalRequest.url?.includes('/auth/refresh-token') &&
      (error.response?.status === 401 ||
        (error.response?.status === 403 &&
          (errMsg.includes('token') || errMsg.includes('expired') || errMsg.includes('unauthorized'))));

    // Admin Studio Silent Token Refresh
    if (isAdminTokenError) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            if (token) {
              originalRequest.headers['Authorization'] = `Bearer ${token}`;
            }
            return apiClient(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshRes = await axios.post(
          `${API_BASE_URL}/auth/refresh-token`,
          {},
          { withCredentials: true }
        );
        const newAdminToken: string | undefined = refreshRes.data?.token;
        if (newAdminToken) {
          localStorage.setItem('token', newAdminToken);
          apiClient.defaults.headers.common['Authorization'] = `Bearer ${newAdminToken}`;
          originalRequest.headers['Authorization'] = `Bearer ${newAdminToken}`;
        }

        processQueue(null, newAdminToken || null);
        return apiClient(originalRequest);
      } catch (refreshErr) {
        processQueue(refreshErr, null);
        localStorage.removeItem('token');
        localStorage.removeItem('admin_user');
        if (window.location.pathname !== '/login') {
          window.location.href = '/login';
        }
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }

    // Consumer Portal Silent Token Refresh
    if (
      !isAdminPortal &&
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !originalRequest.url?.includes('/user-auth/login') &&
      !originalRequest.url?.includes('/user-auth/refresh')
    ) {
      const refreshToken = localStorage.getItem('user_refresh_token');
      if (!refreshToken) {
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers['Authorization'] = `Bearer ${token}`;
            return apiClient(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshRes = await axios.post(`${API_BASE_URL}/user-auth/refresh`, { refreshToken }, { withCredentials: true });
        const newAccessToken = refreshRes.data.token;
        const newRefreshToken = refreshRes.data.refreshToken;

        if (newAccessToken) {
          localStorage.setItem('user_token', newAccessToken);
        }
        if (newRefreshToken) {
          localStorage.setItem('user_refresh_token', newRefreshToken);
        }

        apiClient.defaults.headers.common['Authorization'] = `Bearer ${newAccessToken}`;
        originalRequest.headers['Authorization'] = `Bearer ${newAccessToken}`;

        processQueue(null, newAccessToken);
        return apiClient(originalRequest);
      } catch (refreshErr) {
        processQueue(refreshErr, null);
        localStorage.removeItem('user_token');
        localStorage.removeItem('user_refresh_token');
        localStorage.removeItem('consumer_user');
        localStorage.removeItem('active_profile');
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);
