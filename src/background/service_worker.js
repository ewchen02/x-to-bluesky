const BSKY_PUBLIC_API = "https://public.api.bsky.app";
const SESSION_STORAGE_KEY = "blueskySession";

import {
  MESSAGE_TYPES,
  clearDraft,
  getStoredDraft,
  normalizeDraft,
  saveDraft,
  saveLastResult
} from "../shared/messages.js";

import { validateDraft } from "../shared/validation.js";

import {
  isBlueskyConnected,
  createBlueskyPost
} from "./bluesky_client.js";

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({
    x2bDraft: null,
    x2bLastResult: null
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message)
    .then(sendResponse)
    .catch((error) => {
      sendResponse({ ok: false, error: error.message || "Unexpected error." });
    });

  return true;
});

chrome.runtime.onMessageExternal.addListener(
  (message, sender, sendResponse) => {
    const expectedOrigin = "https://ewchen02.github.io";
    const expectedPath = "/x-to-bluesky/oauth/callback.html";

    let senderUrl;

    try {
      senderUrl = new URL(sender.url);
    } catch {
      sendResponse({ ok: false, error: "Invalid callback sender URL." });
      return;
    }

    if (
      senderUrl.origin !== expectedOrigin ||
      senderUrl.pathname !== expectedPath
    ) {
      sendResponse({ ok: false, error: "Unapproved callback source." });
      return;
    }

    if (message?.type !== "BLUESKY_OAUTH_CALLBACK") {
      sendResponse({ ok: false, error: "Unknown external message." });
      return;
    }

    const { code, state, error, errorDescription } = message.payload || {};

    if (error) {
      sendResponse({
        ok: false,
        error: errorDescription || error
      });
      return;
    }

    if (!code || !state) {
      sendResponse({
        ok: false,
        error: "Callback is missing OAuth code or state."
      });
      return;
    }

    chrome.storage.local.set({
      blueskyOAuthCallback: {
        code,
        state,
        receivedAt: new Date().toISOString()
      }
    })
      .then(() => sendResponse({ ok: true }))
      .catch((error) => {
        sendResponse({
          ok: false,
          error: error.message || "Could not store the OAuth callback."
        });
      });

    return true;
  }
);

async function handleMessage(message) {
  switch (message.type) {
    case MESSAGE_TYPES.X_DRAFT_CAPTURED: {
      const text = message.payload?.text?.trim();

      if (!text) {
        return { ok: false, error: "The captured draft is empty." };
      }

      const draft = {
        text: message.payload?.text,
        imageDataUrls: [],
        capturedAt: new Date().toISOString() // still need?
      };

      await saveDraft(draft);
      return { ok: true };
    }

    case MESSAGE_TYPES.GET_DRAFT:
      return { ok: true, draft: await getStoredDraft() };

    case MESSAGE_TYPES.SAVE_DRAFT_IMAGES: {
      const currentDraft = await getStoredDraft();

      if (!currentDraft) {
        return { ok: false, error: "No X draft is waiting." };
      }

      const imageDataUrls = message.payload?.imageDataUrls || [];

      if (imageDataUrls.length > 4) {
        return { ok: false, error: "Choose no more than four images." };
      }

      await saveDraft({
        ...currentDraft,
        imageDataUrls
      });

      return { ok: true };
    }

    case MESSAGE_TYPES.POST_TO_BLUESKY: {
      const draft = await getStoredDraft();
      const validation = validateDraft(draft);

      if (!validation.valid) {
        return {
          ok: false,
          error: validation.errors.join(" ")
        };
      }

      if (!(await isBlueskyConnected())) {
        return {
          ok: false,
          error: "Connect a Bluesky account before posting."
        };
      }

      const result = await createBlueskyPost({
        ...draft,
        text: validation.text
      });

      if (result.ok) {
        await saveLastResult({
          ...result,
          postedAt: new Date().toISOString()
        });

        await clearDraft();
      }

      return result;
    }

    case "LOGIN_WITH_APP_PASSWORD": {
      const identifier = message.payload?.identifier?.trim();
      const password = message.payload?.password;

      if (!identifier || !password) {
        return {
          ok: false,
          error: "Enter both your Bluesky handle and app password."
        };
      }

      const response = await fetch(
        "https://bsky.social/xrpc/com.atproto.server.createSession",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            identifier,
            password
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        return {
          ok: false,
          error: data?.message || "Bluesky sign-in failed."
        };
      }

      const session = {
        did: data.did,
        handle: data.handle,
        accessJwt: data.accessJwt,
        refreshJwt: data.refreshJwt,
        pdsUrl: data?.didDoc?.service?.find(
          (service) => service.id === "#atproto_pds"
        )?.serviceEndpoint || "https://bsky.social",
        createdAt: new Date().toISOString()
      };

      await chrome.storage.local.set({
        [SESSION_STORAGE_KEY]: session
      });

      return {
        ok: true,
        handle: session.handle,
        did: session.did
      };
    }

    case "LOGOUT_BLUESKY":
      await chrome.storage.local.remove(SESSION_STORAGE_KEY);
      return { ok: true };

    default:
      return { ok: false, error: "Unknown extension message." };
  }
}