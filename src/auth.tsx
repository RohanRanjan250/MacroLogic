import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { makeRedirectUri } from 'expo-auth-session';
import type { Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import { isExpoGo } from './lib/expoGoGuard';

WebBrowser.maybeCompleteAuthSession();

const SKIP_KEY = 'aurafit_skipped_signin';

interface AuthContextValue {
  session: Session | null;
  loading: boolean;
  /** Only ever usable in Expo Go (see isExpoGo) — real builds keep sign-in
   *  mandatory. Lets dev testing skip Google OAuth without weakening the
   *  requirement in anything actually shipped. */
  skipped: boolean;
  signInWithGoogle: () => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  skipSignIn: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [skipped, setSkipped] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isExpoGo()) {
      AsyncStorage.getItem(SKIP_KEY).then(v => { if (v === '1') setSkipped(true); });
    }

    if (!isSupabaseConfigured) { setLoading(false); return; }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  const skipSignIn = useCallback(async () => {
    if (!isExpoGo()) return; // no-op outside Expo Go — sign-in stays mandatory in real builds
    setSkipped(true);
    await AsyncStorage.setItem(SKIP_KEY, '1');
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!isSupabaseConfigured) return { error: 'Supabase is not configured (.env missing).' };

    const redirectTo = makeRedirectUri({ scheme: 'aurafit', path: 'auth-callback' });

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error || !data?.url) return { error: error?.message || 'Could not start Google sign-in.' };

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== 'success' || !result.url) {
      return result.type === 'cancel' ? {} : { error: 'Sign-in was interrupted.' };
    }

    // PKCE flow returns ?code=... on the redirect URL — exchange it for a session.
    const { queryParams } = Linking.parse(result.url);
    const code = queryParams?.code as string | undefined;
    if (!code) return { error: 'No auth code returned from Google.' };

    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
    if (exchangeError) return { error: exchangeError.message };

    return {};
  }, []);

  const signOut = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    await supabase.auth.signOut();
  }, []);

  return (
    <AuthContext.Provider value={{ session, loading, skipped, signInWithGoogle, signOut, skipSignIn }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be inside AuthProvider');
  return ctx;
}
