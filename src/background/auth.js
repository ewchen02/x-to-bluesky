export async function beginBlueskyLogin() {
  /*
    Intentionally not implemented yet.

    OAuth requires:
    - A registered/hosted client metadata URL.
    - PKCE verification.
    - DPoP key management.
    - A redirect back to the extension.
    - Persistent, protected session handling.

    Use @bluesky-social/oauth-client-browser or implement
    the official protocol flow before enabling account connection.
  */

  throw new Error("Bluesky OAuth is not implemented yet.");
}

export async function logoutBluesky() {
  await chrome.storage.local.remove("blueskySession");
}