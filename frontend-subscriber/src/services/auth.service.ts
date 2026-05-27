import { api, clearTokens } from '@/lib/api';
import type { ApiResponse } from '@/lib/api';
import type {
  AuthResponse,
  LoginPayload,
  RegisterPayload,
  SubscriberProfile,
} from '@/lib/types';

export const authService = {
  /** Authenticate with email + password. Returns tokens. */
  async login(payload: LoginPayload): Promise<ApiResponse<any>> {
    const res = await api.post<any>('/auth/login', payload);

    if (res.success && res.data) {
      const tokens = res.data.tokens || res.data;
      if (tokens.access_token) {
        localStorage.setItem('access_token', tokens.access_token);
        localStorage.setItem('refresh_token', tokens.refresh_token);
      }
    }

    return res;
  },

  /** Register a new subscriber account. */
  async register(payload: RegisterPayload): Promise<ApiResponse<AuthResponse>> {
    const res = await api.post<AuthResponse>('/auth/register', payload);

    if (res.success && res.data.tokens) {
      localStorage.setItem('access_token', res.data.tokens.access_token);
      localStorage.setItem('refresh_token', res.data.tokens.refresh_token);
    }

    return res;
  },

  /** Log out the current subscriber — clears tokens. */
  async logout(): Promise<void> {
    try {
      await api.post<void>('/auth/logout', {});
    } catch {
      // Swallow errors — we clear tokens regardless.
    } finally {
      clearTokens();
    }
  },

  /** Fetch the currently authenticated subscriber profile. */
  async getProfile(): Promise<ApiResponse<SubscriberProfile>> {
    return api.get<SubscriberProfile>('/auth/profile');
  },

  /**
   * Request a password reset link. Always resolves successfully —
   * the backend never tells us whether the email exists.
   */
  async forgotPassword(email: string): Promise<ApiResponse<{ success: true }>> {
    return api.post<{ success: true }>('/auth/forgot-password', { email });
  },

  /** Consume a reset token and set a new password. */
  async resetPassword(
    token: string,
    newPassword: string,
  ): Promise<ApiResponse<{ email: string }>> {
    return api.post<{ email: string }>('/auth/reset-password', {
      token,
      new_password: newPassword,
    });
  },
};
