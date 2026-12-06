import React, { useCallback, createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { User, LoginResponseData, GoogleLoginResponseData } from '@/shared/types/auth';
import { friendlyApiError } from '@/shared/lib/api-error';
import { refreshSessionOnce, waitForRefresh } from '@/shared/lib/session-refresh';

interface ApiResponseEnvelope<T = unknown> {
  error?: { code?: string };
  data?: T;
}

interface AuthContextType {
  user: User | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isRestoringSession: boolean;
  login: (email: string, password: string) => Promise<User>;
  loginWithGoogle: (idToken: string) => Promise<{ user: User; isNewUser: boolean; requiresPhone: boolean }>;
  completeAuthSession: (session: LoginResponseData) => void;
  updateProfile: (phone: string, termsAccepted: boolean) => Promise<User>;
  refreshSession: () => Promise<User | null>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Refresh rotates the cookie, so every caller shares one request (see shared/lib/session-refresh).
const restoreSession = refreshSessionOnce;

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // CRITICAL INVARIANT: Access token held strictly in-memory
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isRestoringSession, setIsRestoringSession] = useState(true);

  useEffect(() => {
    let active = true;
    void restoreSession().then(session => {
      if (!active) return;
      if (session) {
        setAccessToken(session.access_token);
        setUser(session.user);
      }
      setIsRestoringSession(false);
    });
    return () => { active = false; };
  }, []);

  // Synchronize in-memory access token when transparently refreshed by API client
  useEffect(() => {
    const handleTokenRefreshed = (event: Event) => {
      const detail = (event as CustomEvent<LoginResponseData>).detail;
      if (detail?.access_token) {
        setAccessToken(detail.access_token);
        if (detail.user) setUser(detail.user);
      }
    };
    window.addEventListener('swiftdrop:token-refreshed', handleTokenRefreshed);
    return () => window.removeEventListener('swiftdrop:token-refreshed', handleTokenRefreshed);
  }, []);

  const completeAuthSession = useCallback((session: LoginResponseData) => {
    setAccessToken(session.access_token);
    setUser(session.user);
  }, []);

  const refreshSession = useCallback(async () => {
    const session = await restoreSession();
    if (!session) return null;
    completeAuthSession(session);
    return session.user;
  }, [completeAuthSession]);

  const login = async (email: string, password: string): Promise<User> => {
    try {
      await waitForRefresh();
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });

      const text = await res.text();
      let data: ApiResponseEnvelope<LoginResponseData> | null = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        // Not a JSON response (e.g. 502/504 Bad Gateway from proxy)
      }

      if (!res.ok) {
        const unavailable = res.status === 502 || res.status === 504 || res.status === 404;
        const fallback = unavailable
          ? 'Sign-in is temporarily unavailable. Please try again later.'
          : res.status === 401 ? 'Check your email and password and try again.' : 'Could not sign in. Please try again.';
        throw new Error(friendlyApiError(res, data?.error?.code, fallback));
      }

      if (!data?.data?.access_token) {
        throw new Error('Could not complete sign-in. Please try again.');
      }

      const loginData: LoginResponseData = data.data;
      setAccessToken(loginData.access_token);
      setUser(loginData.user);
      return loginData.user;
    } catch (err: unknown) {
      if (err instanceof Error && err instanceof TypeError) {
        throw new Error('Could not connect to SwiftDrop. Please try again.');
      }
      throw err;
    }
  };

  const loginWithGoogle = async (idToken: string): Promise<{ user: User; isNewUser: boolean; requiresPhone: boolean }> => {
    try {
      await waitForRefresh();
      const res = await fetch('/api/v1/auth/google', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id_token: idToken }),
      });

      const text = await res.text();
      let data: ApiResponseEnvelope<GoogleLoginResponseData> | null = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {}

      if (!res.ok) {
        const message = 'Could not sign in with Google. Please try again.';
        throw new Error(friendlyApiError(res, data?.error?.code, message));
      }

      if (!data?.data?.access_token) {
        throw new Error('Could not complete Google sign-in. Please try again.');
      }

      const googleData: GoogleLoginResponseData = data.data;
      setAccessToken(googleData.access_token);
      setUser(googleData.user);
      return {
        user: googleData.user,
        isNewUser: googleData.is_new_user,
        requiresPhone: googleData.requires_phone,
      };
    } catch (err: unknown) {
      if (err instanceof Error && err instanceof TypeError) {
        throw new Error('Could not connect to SwiftDrop. Please try again.');
      }
      throw err;
    }
  };

  const updateProfile = async (phone: string, termsAccepted: boolean): Promise<User> => {
    if (!accessToken) {
      throw new Error('You must be authenticated to update profile');
    }
    const res = await fetch('/api/v1/auth/me', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ phone, terms_accepted: termsAccepted }),
    });

    const text = await res.text();
    let data: ApiResponseEnvelope<User> | null = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {}

    if (!res.ok) {
      const message = 'Could not update your profile. Please try again.';
      throw new Error(friendlyApiError(res, data?.error?.code, message));
    }

    if (!data?.data) {
      throw new Error('Could not confirm your profile update. Please try again.');
    }

    const updatedUser: User = data.data;
    setUser(updatedUser);
    return updatedUser;
  };

  const logout = async () => {
    try {
      await waitForRefresh();
      await fetch('/api/v1/auth/logout', { method: 'POST' });
    } catch {}
    setAccessToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        isAuthenticated: !!user && !!accessToken,
        isRestoringSession,
        login,
        loginWithGoogle,
        completeAuthSession,
        updateProfile,
        refreshSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};


export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
