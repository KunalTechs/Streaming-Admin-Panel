export interface UserProfile {
  _id: string;
  name: string;
  avatar: string;
  isKids: boolean;
  hasPin?: boolean;
  languagePreference: string;
}

export interface ConsumerUser {
  id: string;
  email: string;
  profiles: UserProfile[];
}

export interface UserAuthResponse {
  success: boolean;
  message?: string;
  token?: string;
  refreshToken?: string;
  user?: ConsumerUser;
}

export interface UserAuthState {
  user: ConsumerUser | null;
  activeProfile: UserProfile | null;
  userToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (user: ConsumerUser, token?: string, profile?: UserProfile) => void;
  logout: () => void;
  setActiveProfile: (profile: UserProfile) => void;
  setProfiles: (profiles: UserProfile[]) => void;
}

export interface PlaybackSessionResponse {
  success: boolean;
  sessionId?: string;
  error?: string;
  activeCount?: number;
  maxAllowed?: number;
}

export interface AdminConsumerOverview {
  success: boolean;
  totalUsers: number;
  totalProfiles: number;
  kidsProfiles: number;
  activeDeviceTokens: number;
  recentUsers: {
    id: string;
    email: string;
    profileCount: number;
    createdAt: string;
  }[];
}

export interface AdminConsumerAccount {
  id: string;
  email: string;
  isSuspended: boolean;
  suspendedAt?: string | null;
  suspendedReason?: string | null;
  createdAt: string;
  activeDeviceCount: number;
  profiles: UserProfile[];
}

export interface AdminConsumerUsersResponse {
  success: boolean;
  users: AdminConsumerAccount[];
  total: number;
  page: number;
  pages: number;
}

export interface AdminActiveSessionItem {
  userId: string;
  sessionId: string;
  videoId: string;
  lastHeartbeatAt: number;
  ttlSeconds: number;
}

export interface AdminActiveSessionsResponse {
  success: boolean;
  totalActiveStreams: number;
  maxConcurrentPerAccount: number;
  sessions: AdminActiveSessionItem[];
}
