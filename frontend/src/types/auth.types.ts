export interface AdminUser {
  id?: string;
  _id?: string;
  name?: string;
  username?: string;
  email: string;
  role: 'admin' | 'superadmin' | 'editor';
  createdAt?: string;
  updatedAt?: string;
}

export interface LoginResponse {
  message: string;
  token?: string;
  admin?: AdminUser;
  user?: AdminUser;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  role: 'admin' | 'superadmin';
}

export interface AdminListResponse {
  success: boolean;
  results: number;
  data: AdminUser[];
}

export interface AuthState {
  user: AdminUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (user: AdminUser, token?: string) => void;
  logout: () => void;
}

export interface AuditLogEntry {
  _id?: string;
  type?: string;
  action?: string;
  actor?: string;
  target?: string;
  details?: string | Record<string, any>;
  timestamp: string;
}

export interface AuditLogsResponse {
  success: boolean;
  count: number;
  logs: AuditLogEntry[];
}

