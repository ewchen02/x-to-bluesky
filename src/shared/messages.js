export const MESSAGE_TYPES = Object.freeze({
  X_DRAFT_CAPTURED: "X_DRAFT_CAPTURED",
  GET_DRAFT: "GET_DRAFT",
  SAVE_DRAFT_TEXT: "SAVE_DRAFT_TEXT",
  SAVE_DRAFT_IMAGES: "SAVE_DRAFT_IMAGES",
  POST_TO_BLUESKY: "POST_TO_BLUESKY"
});

export const STORAGE_KEYS = Object.freeze({
  DRAFT: "x2bDraft",
  LAST_RESULT: "x2bLastResult",
  BLUESKY_SESSION: "blueskySession"
});

export async function getStoredDraft() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.DRAFT);
  return result[STORAGE_KEYS.DRAFT] ?? null;
}

export async function saveDraft(draft) {
  await chrome.storage.local.set({
    [STORAGE_KEYS.DRAFT]: draft
  });

  return draft;
}

export async function clearDraft() {
  await chrome.storage.local.remove(STORAGE_KEYS.DRAFT);
}

export async function getLastResult() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.LAST_RESULT);
  return result[STORAGE_KEYS.LAST_RESULT] ?? null;
}

export async function saveLastResult(result) {
  await chrome.storage.local.set({
    [STORAGE_KEYS.LAST_RESULT]: result
  });

  return result;
}

export async function clearLastResult() {
  await chrome.storage.local.remove(STORAGE_KEYS.LAST_RESULT);
}

export function createDraft({
  text = "",
  imageDataUrls = [],
  capturedAt = new Date().toISOString()
} = {}) {
  return {
    text,
    imageDataUrls,
    capturedAt
  };
}

export function normalizeDraft(draft = {}) {
  return createDraft({
    text: typeof draft.text === "string" ? draft.text : "",
    imageDataUrls: Array.isArray(draft.imageDataUrls)
      ? draft.imageDataUrls.filter((value) => typeof value === "string")
      : [],
    capturedAt: typeof draft.capturedAt === "string"
      ? draft.capturedAt
      : new Date().toISOString()
  });
}