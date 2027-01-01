import { deleteApp, getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  updateProfile,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'vinaypidugu2005@gmail.com';
export const DEV_APP_DOMAIN = 'ais-dev-vp5ylyuyqpnxjurel3zybz-811468320080.asia-east1.run.app';
export const SHARED_APP_DOMAIN = 'ais-pre-vp5ylyuyqpnxjurel3zybz-811468320080.asia-east1.run.app';

// Prevent duplicate Firebase initialization across HMR/module reloads
const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export interface FirebaseConfigHealth {
  configured: boolean;
  missingFields: string[];
  projectId: string;
  authDomain: string;
  hasRecaptchaSiteKey: boolean;
}

export function getFirebaseConfigHealth(): FirebaseConfigHealth {
  const required: Array<keyof typeof firebaseConfig> = [
    'apiKey',
    'authDomain',
    'projectId',
    'appId',
  ];
  const missingFields = required.filter(
    (k) => !firebaseConfig[k] || String(firebaseConfig[k]).trim().length === 0
  );
  return {
    configured: missingFields.length === 0,
    missingFields,
    projectId: firebaseConfig.projectId || '',
    authDomain: firebaseConfig.authDomain || '',
    hasRecaptchaSiteKey: Boolean(firebaseConfig.recaptchaSiteKey?.trim()),
  };
}

export function setFirebaseAuthLanguage(lang: 'te' | 'en'): void {
  try {
    auth.languageCode = lang === 'te' ? 'te' : 'en';
  } catch {
    // non-fatal
  }
}

export async function getCurrentIdToken(): Promise<string | null> {
  try {
    if (!auth.currentUser) return null;
    return await auth.currentUser.getIdToken();
  } catch {
    return null;
  }
}

export interface PhoneRecaptchaCallbacks {
  onSolved?: () => void;
  onExpired?: () => void;
  onError?: () => void;
}

export function clearPhoneRecaptcha(
  verifier: RecaptchaVerifier | null,
  containerId?: string
): void {
  if (verifier) {
    try {
      verifier.clear();
    } catch {
      // ignore widget teardown errors
    }
  }
  if (containerId && typeof document !== 'undefined') {
    const el = document.getElementById(containerId);
    if (el) {
      el.innerHTML = '';
    }
  }
}

export async function createPhoneRecaptcha(
  containerId: string,
  callbacks?: PhoneRecaptchaCallbacks
): Promise<RecaptchaVerifier> {
  const container = typeof document !== 'undefined' ? document.getElementById(containerId) : null;
  if (!container) {
    throw Object.assign(new Error('reCAPTCHA container element is not ready.'), {
      code: 'auth/captcha-container-missing',
    });
  }

  // Ensure no stale widget remains inside container before rendering
  container.innerHTML = '';

  const verifier = new RecaptchaVerifier(auth, containerId, {
    size: 'normal',
    callback: () => {
      callbacks?.onSolved?.();
    },
    'expired-callback': () => {
      callbacks?.onExpired?.();
    },
    'error-callback': () => {
      callbacks?.onError?.();
    },
  });

  // Render eagerly so unauthorized-domain / script errors fail fast and clearly
  await verifier.render();
  return verifier;
}

export async function sendFirebasePhoneOtp(
  phoneE164: string,
  verifier: RecaptchaVerifier
): Promise<ConfirmationResult> {
  const cleaned = phoneE164.trim();
  if (!/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    throw Object.assign(new Error('Invalid E.164 phone number format.'), {
      code: 'auth/invalid-phone-number',
    });
  }
  return signInWithPhoneNumber(auth, cleaned, verifier);
}

export interface FormattedPhoneAuthError {
  code: string;
  message: string;
  isConfigIssue: boolean;
}

export function formatFirebasePhoneAuthError(
  err: unknown,
  lang: 'te' | 'en'
): FormattedPhoneAuthError {
  const isTe = lang === 'te';
  const rawCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const code = rawCode.toLowerCase();
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code.includes('unauthorized-domain') || rawMsg.toLowerCase().includes('unauthorized domain')) {
    return {
      code: rawCode || 'auth/unauthorized-domain',
      isConfigIssue: true,
      message: isTe
        ? `ఈ డొమైన్ (${host || 'current domain'}) Firebase Authorized domains లో అనుమతించబడలేదు. Firebase Console → Authentication → Settings → Authorized domains లో "${host || DEV_APP_DOMAIN}", "${DEV_APP_DOMAIN}", మరియు "${SHARED_APP_DOMAIN}" ను చేర్చండి.`
        : `Domain "${host || 'current host'}" is not authorized in Firebase Auth. Add "${host || DEV_APP_DOMAIN}", "${DEV_APP_DOMAIN}", and "${SHARED_APP_DOMAIN}" under Firebase Console → Authentication → Settings → Authorized domains.`,
    };
  }

  if (code.includes('operation-not-allowed')) {
    return {
      code: rawCode,
      isConfigIssue: true,
      message: isTe
        ? 'Firebase Console లో Phone Sign-In ఆన్ చేయబడలేదు. Authentication → Sign-in method → Phone ఎనేబుల్ చేసి సేవ్ చేయండి.'
        : 'Firebase Phone Sign-In provider is disabled. Enable Authentication → Sign-in method → Phone in Firebase Console and save.',
    };
  }

  if (code.includes('billing-not-enabled')) {
    return {
      code: rawCode,
      isConfigIssue: true,
      message: isTe
        ? 'నిజమైన SMS OTP పంపడానికి Firebase ప్రాజెక్ట్‌లో Blaze బిల్లింగ్ యాక్టివ్ కావాలి (లేదా పరీక్ష కోసం Firebase Console లో Test phone numbers జోడించండి).'
        : 'Live SMS delivery requires Firebase Blaze billing enabled on this project. For development testing without billing, add test phone numbers under Firebase Console → Authentication → Sign-in method → Phone.',
    };
  }

  if (
    code.includes('captcha-check-failed') ||
    code.includes('invalid-app-credential') ||
    code.includes('missing-app-credential') ||
    code.includes('app-not-authorized') ||
    code.includes('web-storage-unsupported')
  ) {
    return {
      code: rawCode || 'auth/invalid-app-credential',
      isConfigIssue: true,
      message: isTe
        ? 'Firebase reCAPTCHA ధృవీకరణ విఫలమైంది. దయచేసి ఈ డొమైన్ Authorized domains లో ఉందని నిర్ధారించి, పేజీ రిఫ్రెష్ చేసి "I\'m not a robot" బాక్స్‌ను పూర్తి చేయండి. (యాడ్-బ్లాకర్ ఉంటే తాత్కాలికంగా ఆపండి.)'
        : 'Firebase reCAPTCHA verification failed. Verify this domain is authorized in Firebase Console, disable any blocker on google.com/recaptcha, refresh, and complete the checkbox again.',
    };
  }

  if (code.includes('invalid-phone-number')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'దయచేసి సరైన 10 అంకెల భారతీయ మొబైల్ నంబర్ (+91) నమోదు చేయండి.'
        : 'Please enter a valid 10-digit Indian mobile number (+91).',
    };
  }

  if (code.includes('too-many-requests') || code.includes('quota-exceeded')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'SMS పరిమితి తాత్కాలికంగా ముగిసింది. దయచేసి కొన్ని నిమిషాలు ఆగి మళ్లీ ప్రయత్నించండి.'
        : 'SMS rate limit or daily quota reached. Please wait a few minutes and try again.',
    };
  }

  if (code.includes('network-request-failed')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'ఇంటర్నెట్ కనెక్షన్ అందుబాటులో లేదు. మీ నెట్‌వర్క్ తనిఖీ చేసి మళ్లీ ప్రయత్నించండి.'
        : 'Network error while contacting Firebase Auth. Please check your connection and try again.',
    };
  }

  if (code.includes('invalid-verification-code') || code.includes('missing-verification-code')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'తప్పు 6 అంకెల OTP కోడ్. SMS లో వచ్చిన సరైన కోడ్‌ను నమోదు చేయండి.'
        : 'Incorrect 6-digit OTP code. Please check the SMS and try again.',
    };
  }

  if (code.includes('code-expired') || code.includes('session-expired')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'OTP గడువు ముగిసింది. దయచేసి కొత్త SMS OTP పొందండి.'
        : 'This OTP code has expired. Please request a new SMS OTP.',
    };
  }

  if (code.includes('captcha-container-missing')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'reCAPTCHA లోడ్ కాలేదు. దయచేసి మళ్లీ "SMS OTP పంపండి" నొక్కండి.'
        : 'reCAPTCHA widget was not ready yet. Please click "Send SMS OTP" again.',
    };
  }

  return {
    code: rawCode || 'auth/unknown',
    isConfigIssue: false,
    message: rawMsg
      ? (isTe ? `ఫోన్ OTP లోపం: ${rawMsg}` : `Phone OTP error: ${rawMsg}`)
      : (isTe ? 'ఫోన్ OTP అందుబాటులో లేదు.' : 'Phone authentication is currently unavailable.'),
  };
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): Error {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((p) => ({
          providerId: p.providerId,
          displayName: p.displayName,
          email: p.email,
          photoUrl: p.photoURL,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return new Error(JSON.stringify(errInfo));
}

export async function signInWithGooglePopup(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signUpWithEmailPassword(
  email: string,
  password: string,
  displayName?: string
): Promise<{ user: User; verificationSent: boolean }> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const trimmedName = (displayName || '').trim();
  if (trimmedName) {
    try {
      await updateProfile(cred.user, { displayName: trimmedName.slice(0, 120) });
    } catch {
      // non-fatal; fallback name will be used after email verification
    }
  }
  let verificationSent = false;
  try {
    await sendEmailVerification(cred.user);
    verificationSent = true;
  } catch {
    verificationSent = false;
  }
  return { user: cred.user, verificationSent };
}

export function formatFirebaseGoogleAuthError(
  err: unknown,
  lang: 'te' | 'en'
): FormattedPhoneAuthError {
  const isTe = lang === 'te';
  const rawCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const code = rawCode.toLowerCase();
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code.includes('popup-closed-by-user')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'Google సైన్ ఇన్ విండో మూసివేయబడింది. దయచేసి మళ్లీ ప్రయత్నించండి.'
        : 'Google sign-in popup was closed before completing. Please try again.',
    };
  }

  if (code.includes('cancelled-popup-request')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'ముందస్తు సైన్ ఇన్ అభ్యర్థన రద్దు చేయబడింది. దయచేసి మళ్లీ క్లిక్ చేయండి.'
        : 'Sign-in popup request was cancelled. Please click Continue with Google once.',
    };
  }

  if (code.includes('popup-blocked')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'బ్రౌజర్ Google సైన్ ఇన్ పాప్-అప్‌ను బ్లాక్ చేసింది. దయచేసి ఈ సైట్‌కు పాప్-అప్‌లను అనుమతించి మళ్లీ ప్రయత్నించండి.'
        : 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.',
    };
  }

  if (code.includes('unauthorized-domain') || rawMsg.toLowerCase().includes('unauthorized domain')) {
    return {
      code: rawCode || 'auth/unauthorized-domain',
      isConfigIssue: true,
      message: isTe
        ? `ఈ డొమైన్ (${host || 'current domain'}) Firebase Authorized domains లో అనుమతించబడలేదు. Firebase Console → Authentication → Settings → Authorized domains లో "${host || DEV_APP_DOMAIN}" ను చేర్చండి.`
        : `Domain "${host || 'current host'}" is not authorized in Firebase Auth. Add "${host || DEV_APP_DOMAIN}" under Firebase Console → Authentication → Settings → Authorized domains.`,
    };
  }

  if (code.includes('operation-not-allowed')) {
    return {
      code: rawCode,
      isConfigIssue: true,
      message: isTe
        ? 'Firebase Console లో Google Sign-In ఆన్ చేయబడలేదు. Authentication → Sign-in method → Google ఎనేబుల్ చేసి సేవ్ చేయండి.'
        : 'Google Sign-In provider is disabled in Firebase. Enable Authentication → Sign-in method → Google in Firebase Console and save.',
    };
  }

  if (code.includes('account-exists-with-different-credential')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'ఈ ఇమెయిల్‌తో ఇప్పటికే వేరే పద్ధతిలో ఖాతా ఉంది (ఉదా: ఇమెయిల్ & పాస్‌వర్డ్). దయచేసి ఆ పద్ధతితో సైన్ ఇన్ చేయండి.'
        : 'An account already exists with this email using a different sign-in method (such as Email & Password). Please sign in using that method.',
    };
  }

  if (code.includes('user-disabled')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'ఈ ఖాతా తాత్కాలికంగా నిలిపివేయబడింది. దయచేసి అడ్మినిస్ట్రేటర్‌ను సంప్రదించండి.'
        : 'This account has been disabled. Please contact the administrator.',
    };
  }

  if (code.includes('too-many-requests')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'చాలా ప్రయత్నాలు జరిగాయి. దయచేసి కొన్ని నిమిషాలు ఆగి మళ్లీ ప్రయత్నించండి.'
        : 'Too many sign-in attempts. Please wait a few minutes and try again.',
    };
  }

  if (code.includes('network-request-failed')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'ఇంటర్నెట్ కనెక్షన్ అందుబాటులో లేదు. మీ నెట్‌వర్క్ తనిఖీ చేసి మళ్లీ ప్రయత్నించండి.'
        : 'Network error while contacting Google Sign-In. Please check your connection and try again.',
    };
  }

  if (rawMsg.startsWith('{') && rawMsg.includes('operationType')) {
    return {
      code: 'firestore/profile-sync',
      isConfigIssue: false,
      message: isTe
        ? 'ఖాతా ప్రొఫైల్ సేవ్ చేయడంలో తాత్కాలిక సమస్య వచ్చింది. దయచేసి మళ్లీ ప్రయత్నించండి.'
        : 'Could not sync your citizen profile right now. Please try signing in again.',
    };
  }

  return {
    code: rawCode || 'auth/unknown',
    isConfigIssue: false,
    message: isTe
      ? 'Google సైన్ ఇన్ పూర్తి కాలేదు. దయచేసి మళ్లీ ప్రయత్నించండి.'
      : rawMsg
        ? `Google sign-in failed: ${rawMsg}`
        : 'Google sign-in could not be completed. Please try again.',
  };
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

/**
 * Creates a real Firebase Email/Password account using a temporary secondary
 * Firebase App instance so the currently signed-in Administrator stays logged in.
 * Passwords are sent straight to Firebase Auth and are never persisted in Firestore.
 */
export async function createOfficialAuthAccount(params: {
  email: string;
  password: string;
  displayName: string;
  lang: 'te' | 'en';
}): Promise<{ uid: string; email: string; verificationSent: boolean }> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = params.displayName.trim().slice(0, 120);
  const secondaryName = `gp-official-provision-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const secondaryApp = initializeApp(firebaseConfig, secondaryName);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    secondaryAuth.languageCode = params.lang === 'te' ? 'te' : 'en';
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, params.password);
    if (cleanName) {
      try {
        await updateProfile(cred.user, { displayName: cleanName });
      } catch {
        // non-fatal
      }
    }
    let verificationSent = false;
    try {
      await sendEmailVerification(cred.user);
      verificationSent = true;
    } catch {
      verificationSent = false;
    }
    return { uid: cred.user.uid, email: cleanEmail, verificationSent };
  } finally {
    try {
      await signOut(secondaryAuth);
    } catch {
      // non-fatal
    }
    try {
      await deleteApp(secondaryApp);
    } catch {
      // non-fatal
    }
  }
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw Object.assign(new Error('No signed-in user to verify.'), {
      code: 'auth/no-current-user',
    });
  }
  await sendEmailVerification(auth.currentUser);
}

export async function refreshAuthVerification(): Promise<User | null> {
  const user = auth.currentUser;
  if (!user) return null;
  await user.reload();
  await user.getIdToken(true);
  return auth.currentUser;
}

export async function sendPasswordReset(email: string): Promise<void> {
  const cleaned = email.trim();
  if (!cleaned) {
    throw Object.assign(new Error('Please enter your email address first.'), {
      code: 'auth/missing-email',
    });
  }
  await sendPasswordResetEmail(auth, cleaned);
}

export function formatFirebaseEmailAuthError(
  err: unknown,
  lang: 'te' | 'en'
): FormattedPhoneAuthError {
  const isTe = lang === 'te';
  const rawCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const code = rawCode.toLowerCase();
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code.includes('unauthorized-domain') || rawMsg.toLowerCase().includes('unauthorized domain')) {
    return {
      code: rawCode || 'auth/unauthorized-domain',
      isConfigIssue: true,
      message: isTe
        ? `ఈ డొమైన్ (${host || 'current domain'}) Firebase Authorized domains లో అనుమతించబడలేదు. Firebase Console → Authentication → Settings → Authorized domains లో "${host || DEV_APP_DOMAIN}" ను చేర్చండి.`
        : `Domain "${host || 'current host'}" is not authorized in Firebase Auth. Add "${host || DEV_APP_DOMAIN}" under Firebase Console → Authentication → Settings → Authorized domains.`,
    };
  }

  if (code.includes('operation-not-allowed')) {
    return {
      code: rawCode,
      isConfigIssue: true,
      message: isTe
        ? 'Firebase Console లో Email/Password Sign-In ఆన్ చేయబడలేదు. Authentication → Sign-in method → Email/Password ఎనేబుల్ చేసి సేవ్ చేయండి.'
        : 'Firebase Email/Password Sign-In provider is disabled. Enable Authentication → Sign-in method → Email/Password in Firebase Console and save.',
    };
  }

  if (code.includes('email-already-in-use')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'ఈ ఇమెయిల్‌తో ఇప్పటికే ఖాతా ఉంది. దయచేసి సైన్ ఇన్ చేయండి లేదా పాస్‌వర్డ్ రీసెట్ చేయండి.'
        : 'An account already exists with this email. Please sign in instead or reset your password.',
    };
  }

  if (
    code.includes('invalid-credential') ||
    code.includes('wrong-password') ||
    code.includes('user-not-found')
  ) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'ఇమెయిల్ లేదా పాస్‌వర్డ్ తప్పుగా ఉంది. దయచేసి మళ్లీ తనిఖీ చేయండి.'
        : 'Incorrect email or password. Please check your credentials and try again.',
    };
  }

  if (code.includes('weak-password')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'పాస్‌వర్డ్ బలహీనంగా ఉంది. కనీసం 6 అక్షరాలతో బలమైన పాస్‌వర్డ్ ఎంచుకోండి.'
        : 'Password is too weak. Please choose at least 6 characters.',
    };
  }

  if (code.includes('invalid-email') || code.includes('missing-email')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'దయచేసి సరైన ఇమెయిల్ చిరునామాను నమోదు చేయండి.'
        : 'Please enter a valid email address.',
    };
  }

  if (code.includes('user-disabled')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'ఈ ఖాతా తాత్కాలికంగా నిలిపివేయబడింది. దయచేసి అడ్మినిస్ట్రేటర్‌ను సంప్రదించండి.'
        : 'This account has been disabled. Please contact the administrator.',
    };
  }

  if (code.includes('too-many-requests')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'చాలా ప్రయత్నాలు జరిగాయి. దయచేసి కొన్ని నిమిషాలు ఆగి మళ్లీ ప్రయత్నించండి.'
        : 'Too many attempts. Please wait a few minutes and try again.',
    };
  }

  if (code.includes('network-request-failed')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'ఇంటర్నెట్ కనెక్షన్ అందుబాటులో లేదు. మీ నెట్‌వర్క్ తనిఖీ చేసి మళ్లీ ప్రయత్నించండి.'
        : 'Network error while contacting Firebase Auth. Please check your connection and try again.',
    };
  }

  if (code.includes('no-current-user')) {
    return {
      code: rawCode,
      isConfigIssue: false,
      message: isTe
        ? 'ప్రస్తుతం సైన్ ఇన్ చేసిన ఖాతా లేదు. దయచేసి మళ్లీ సైన్ ఇన్ చేయండి.'
        : 'No signed-in session found. Please sign in again.',
    };
  }

  return {
    code: rawCode || 'auth/unknown',
    isConfigIssue: false,
    message: rawMsg
      ? (isTe ? `ఇమెయిల్ సైన్-ఇన్ లోపం: ${rawMsg}` : `Email auth error: ${rawMsg}`)
      : (isTe ? 'ఇమెయిల్ సైన్-ఇన్ అందుబాటులో లేదు.' : 'Email authentication is currently unavailable.'),
  };
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

let connectionTested = false;
export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionTested) return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('offline')) {
      console.warn('Firestore client appears offline.');
    }
    return false;
  }
}
