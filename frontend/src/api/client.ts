
import axios, { AxiosError } from 'axios';
import type { InternalAxiosRequestConfig } from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

export const tokenStorage = {
  getAccess: () => localStorage.getItem('sp_access_token'),
  getRefresh: () => localStorage.getItem('sp_refresh_token'),
  setTokens: (access: string, refresh?: string) => {
    localStorage.setItem('sp_access_token', access);
    if (refresh) localStorage.setItem('sp_refresh_token', refresh);
  },
  clear: () => {
    localStorage.removeItem('sp_access_token');
    localStorage.removeItem('sp_refresh_token');
  },
};

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = tokenStorage.getAccess();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let isRefreshing = false;
let failedQueue: Array<{
  resolve: (token: string) => void;
  reject: (err: unknown) => void;
}> = [];

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) prom.reject(error);
    else if (token) prom.resolve(token);
  });
  failedQueue = [];
};

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
      const refresh = tokenStorage.getRefresh();
      if (!refresh) {
        tokenStorage.clear();
        window.location.href = '/login';
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({
           resolve: (token: string) => {
  originalRequest.headers = originalRequest.headers ?? {};
  originalRequest.headers.Authorization = `Bearer ${token}`;
  resolve(apiClient(originalRequest));
},
            reject,
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        // Adjust '/api/token/refresh/' if your accounts/urls.py uses a different path
        const { data } = await axios.post(`${API_BASE_URL}/api/token/refresh/`, { refresh });
        tokenStorage.setTokens(data.access, data.refresh);
        processQueue(null, data.access);
        originalRequest.headers.Authorization = `Bearer ${data.access}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        tokenStorage.clear();
        window.location.href = '/login';
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);