export interface AuthUser {
  id: number;
  email: string;
  created_at: string;
}

export type AuthScreenState =
  | 'checking'
  | 'logged_out'
  | 'signing_up'
  | 'logged_in'
  | 'session_expired';

export interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
  };
}
