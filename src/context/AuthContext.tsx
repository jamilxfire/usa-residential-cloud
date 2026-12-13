import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { bootstrapCatalogIfNeeded, checkIsAdminUser, ensureUserProfile } from '../lib/dbService';
import type { UserProfile } from '../types';

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  loading: boolean;
  loginWithEmail: (email: string, password: string, rememberMe: boolean) => Promise<boolean>;
  signupWithEmail: (name: string, email: string, password: string, rememberMe: boolean) => Promise<boolean>;
  loginWithGoogle: (rememberMe: boolean) => Promise<boolean>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const pendingSignupNameRef = useRef<Record<string, string>>({});

  async function syncUserAndRole(user: User, preferredName?: string): Promise<{ profileData: UserProfile; adminFlag: boolean }> {
    const emailKey = (user.email || '').trim().toLowerCase();
    const resolvedName =
      preferredName ||
      (emailKey ? pendingSignupNameRef.current[emailKey] : undefined) ||
      user.displayName ||
      user.email?.split('@')[0] ||
      'Cloud User';

    const profileData = await ensureUserProfile(
      user.uid,
      user.email || '',
      resolvedName,
      user.emailVerified
    );
    const adminFlag = await checkIsAdminUser(user.uid, user.email, user.emailVerified);
    if (adminFlag) {
      await bootstrapCatalogIfNeeded(true).catch(() => {});
    }
    return { profileData, adminFlag };
  }

  useEffect(() => {
    let profileUnsub: (() => void) | null = null;

    const authUnsub = onAuthStateChanged(auth, async (user) => {
      if (profileUnsub) {
        profileUnsub();
        profileUnsub = null;
      }

      setFirebaseUser(user);

      if (!user) {
        setProfile(null);
        setIsAdmin(false);
        setAuthReady(true);
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const { profileData, adminFlag } = await syncUserAndRole(user);
        setProfile(profileData);
        setIsAdmin(adminFlag);

        const userPath = `users/${user.uid}`;
        profileUnsub = onSnapshot(
          doc(db, 'users', user.uid),
          (snap) => {
            if (snap.exists()) {
              setProfile(snap.data() as UserProfile);
            }
            setAuthReady(true);
            setLoading(false);
          },
          (error) => {
            handleFirestoreError(error, OperationType.GET, userPath);
          }
        );
      } catch (err) {
        console.error('Auth sync error:', err);
        setIsAdmin(false);
        setAuthReady(true);
        setLoading(false);
      }
    });

    return () => {
      authUnsub();
      if (profileUnsub) profileUnsub();
    };
  }, []);

  async function applyPersistence(rememberMe: boolean) {
    try {
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
    } catch {
      // Fallback gracefully if browser restricts persistent storage
    }
  }

  async function loginWithEmail(email: string, password: string, rememberMe: boolean): Promise<boolean> {
    await applyPersistence(rememberMe);
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const { profileData, adminFlag } = await syncUserAndRole(cred.user);
    setFirebaseUser(cred.user);
    setProfile(profileData);
    setIsAdmin(adminFlag);
    return adminFlag;
  }

  async function signupWithEmail(
    name: string,
    email: string,
    password: string,
    rememberMe: boolean
  ): Promise<boolean> {
    await applyPersistence(rememberMe);
    const cleanEmail = email.trim();
    const cleanName = name.trim();
    const emailKey = cleanEmail.toLowerCase();
    if (cleanName) {
      pendingSignupNameRef.current[emailKey] = cleanName;
    }

    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      if (cleanName) {
        await updateProfile(cred.user, { displayName: cleanName });
      }
      try {
        await sendEmailVerification(cred.user);
      } catch {
        // Verification email best-effort
      }
      const { profileData, adminFlag } = await syncUserAndRole(cred.user, cleanName);
      setFirebaseUser(cred.user);
      setProfile(profileData);
      setIsAdmin(adminFlag);
      return adminFlag;
    } finally {
      delete pendingSignupNameRef.current[emailKey];
    }
  }

  async function loginWithGoogle(rememberMe: boolean): Promise<boolean> {
    await applyPersistence(rememberMe);
    const cred = await signInWithPopup(auth, googleProvider);
    const { profileData, adminFlag } = await syncUserAndRole(cred.user);
    setFirebaseUser(cred.user);
    setProfile(profileData);
    setIsAdmin(adminFlag);
    return adminFlag;
  }

  async function resetPassword(email: string): Promise<void> {
    await sendPasswordResetEmail(auth, email.trim());
  }

  async function resendVerification(): Promise<void> {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  }

  async function refreshVerificationStatus(): Promise<boolean> {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    setFirebaseUser({ ...refreshed } as User);
    const { profileData, adminFlag } = await syncUserAndRole(refreshed);
    setProfile(profileData);
    setIsAdmin(adminFlag);
    return refreshed.emailVerified;
  }

  async function logout(): Promise<void> {
    await signOut(auth);
    setFirebaseUser(null);
    setProfile(null);
    setIsAdmin(false);
  }

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        profile,
        isAdmin,
        loading,
        loginWithEmail,
        signupWithEmail,
        loginWithGoogle,
        resetPassword,
        resendVerification,
        refreshVerificationStatus,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
