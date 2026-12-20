import { getFirebaseWebConfig } from "./firebaseMessaging.js";

export function isGoogleSignInConfigured() {
  const config = getFirebaseWebConfig();
  return Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
}

async function getGoogleAuth() {
  const config = getFirebaseWebConfig();
  if (!config.apiKey || !config.authDomain || !config.projectId || !config.appId) {
    const error = new Error("Google Sign-In is not configured.");
    error.code = "auth/not-configured";
    throw error;
  }
  const [{ getApps, initializeApp }, { getAuth }] = await Promise.all([
    import("firebase/app"),
    import("firebase/auth")
  ]);
  const existing = getApps();
  const app = existing.length ? existing[0] : initializeApp(config);
  return getAuth(app);
}

function googleProvider(GoogleAuthProvider) {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  provider.addScope("email");
  provider.addScope("profile");
  return provider;
}

export async function signInWithGoogleAccount() {
  const auth = await getGoogleAuth();
  const {
    GoogleAuthProvider,
    signInWithPopup,
    signInWithRedirect,
    signOut
  } = await import("firebase/auth");
  try {
    const result = await signInWithPopup(auth, googleProvider(GoogleAuthProvider));
    const credential = await result.user.getIdToken();
    await signOut(auth).catch(() => {});
    return { credential, redirecting: false };
  } catch (error) {
    const fallbackCodes = ["auth/popup-blocked", "auth/operation-not-supported-in-this-environment"];
    if (fallbackCodes.includes(error?.code)) {
      await signInWithRedirect(auth, googleProvider(GoogleAuthProvider));
      return { credential: "", redirecting: true };
    }
    throw error;
  }
}

export async function readGoogleRedirectCredential() {
  if (!isGoogleSignInConfigured()) {
    return null;
  }
  const auth = await getGoogleAuth();
  const { getRedirectResult, signOut } = await import("firebase/auth");
  const result = await getRedirectResult(auth);
  if (!result?.user) {
    return null;
  }
  const credential = await result.user.getIdToken();
  await signOut(auth).catch(() => {});
  return { credential };
}

export function googleAuthErrorMessage(error) {
  const code = String(error?.code || "");
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
    return "Google sign-in was cancelled. You can try again or use your password.";
  }
  if (code === "auth/network-request-failed") {
    return "Google sign-in could not reach Google. Check your connection and try again.";
  }
  if (code === "auth/operation-not-allowed") {
    return "Google Sign-In is not enabled for this Firebase project yet. Ask the administrator to enable the Google provider.";
  }
  if (code === "auth/unauthorized-domain") {
    return "This website domain is not authorized for Google Sign-In yet. Ask the administrator to add it in Firebase Authentication settings.";
  }
  if (code === "auth/not-configured") {
    return "Google Sign-In is not configured yet. Use your password for now.";
  }
  return "Google sign-in could not be completed. Please try again or use your password.";
}
