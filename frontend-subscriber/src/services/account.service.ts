import { api } from '@/lib/api';
import type { ApiResponse } from '@/lib/api';

export type AccountUserRole = 'owner' | 'member';
export type AccountUserStatus = 'active' | 'invited' | 'suspended';
export type AccountPhoneStatus = 'active' | 'pending';

export interface AccountPhone {
  id: string;
  phone: string;
  label: string | null;
  is_primary: boolean;
  status: AccountPhoneStatus;
  invited_at: string | null;
  activated_at: string | null;
  created_at: string;
}

export interface AccountUser {
  id: string;
  email: string;
  name: string | null;
  role: AccountUserRole;
  status: AccountUserStatus;
  last_login_at: string | null;
  created_at: string;
}

export interface AddPhoneResult extends AccountPhone {
  confirmation_token?: string;
}

export interface InviteUserResult {
  id: string;
  email: string;
  invite_token: string;
}

export const accountService = {
  // Phones
  listPhones: () => api.get<AccountPhone[]>('/account/phones'),
  addPhone: (data: {
    phone: string;
    label?: string | null;
    mode?: 'dashboard' | 'whatsapp_invite';
  }) => api.post<AddPhoneResult>('/account/phones', data),
  removePhone: (id: string) => api.delete<void>(`/account/phones/${id}`),

  // Users
  listUsers: () => api.get<AccountUser[]>('/account/users'),
  inviteUser: (data: { email: string; name?: string | null }) =>
    api.post<InviteUserResult>('/account/users', data),
  removeUser: (id: string) => api.delete<void>(`/account/users/${id}`),

  // Self
  getMe: () =>
    api.get<AccountUser & { subscriber_id: string }>('/account/me'),
  updateMe: (data: { name?: string | null; email?: string }) =>
    api.patch<AccountUser>('/account/me', data),
  changePassword: (data: {
    current_password: string;
    new_password: string;
  }) => api.post<void>('/account/me/password', data),

  // Public invite accept (no auth header needed; api.post sends an empty
  // Bearer token gracefully)
  acceptInvite: (data: { token: string; password: string }) =>
    api.post<{ user_id: string; email: string; subscriber_id: string }>(
      '/account/invite/accept',
      data,
    ),
};
