import axios from 'axios';

export const apiClient = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
});

apiClient.interceptors.request.use((config) => {
  const correlationId = `client-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  config.headers['X-Correlation-ID'] = correlationId;

  const adminToken = localStorage.getItem('token');
  const userToken = localStorage.getItem('user_token');

  if (config.url?.includes('/user-auth') || config.url?.includes('/sessions')) {
    if (userToken) {
      config.headers['Authorization'] = `Bearer ${userToken}`;
    }
  } else {
    if (adminToken) {
      config.headers['Authorization'] = `Bearer ${adminToken}`;
    } else if (userToken) {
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

    // Check if error is 401 Unauthorized and not already retrying
    if (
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
        const refreshRes = await axios.post('/api/user-auth/refresh', { refreshToken }, { withCredentials: true });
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
