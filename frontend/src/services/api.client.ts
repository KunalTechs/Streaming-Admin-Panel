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
