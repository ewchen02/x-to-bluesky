const SESSION_STORAGE_KEY = "blueskySession";
const MAX_BLUESKY_CHARACTERS = 300;
const MAX_IMAGES = 4;
const MAX_IMAGE_BYTES = 1_000_000;

export async function isBlueskyConnected() {
  const { [SESSION_STORAGE_KEY]: session } =
    await chrome.storage.local.get(SESSION_STORAGE_KEY);

  return Boolean(session?.accessJwt && session?.did && session?.pdsUrl);
}

export async function createBlueskyPost(draft) {
  const text = draft?.text?.trim() || "";
  const imageDataUrls = Array.isArray(draft?.imageDataUrls)
    ? draft.imageDataUrls
    : [];

  const validationError = validatePostInput(text, imageDataUrls);

  if (validationError) {
    return { ok: false, error: validationError };
  }

  let session = await getSession();

  if (!session) {
    return {
      ok: false,
      error: "Connect a Bluesky account before posting."
    };
  }

  try {
    let response = await createPostWithRetry(session, text, imageDataUrls);
    const data = await readJsonSafely(response);

    if (!response.ok) {
      return {
        ok: false,
        error: data?.message || "Bluesky rejected the post."
      };
    }

    return {
      ok: true,
      uri: data.uri,
      cid: data.cid,
      postUrl: makePostUrl(session.handle, data.uri)
    };
  } catch (error) {
    console.error("Bluesky post error:", error);

    return {
      ok: false,
      error: error.message || "Could not create the Bluesky post."
    };
  }
}

async function createPostWithRetry(session, text, imageDataUrls) {
  let currentSession = session;

  let response = await createPost(currentSession, text, imageDataUrls);

  if (response.status !== 401) {
    return response;
  }

  currentSession = await refreshSession(currentSession);
  return createPost(currentSession, text, imageDataUrls);
}

async function createPost(session, text, imageDataUrls) {
  const imageEmbed = imageDataUrls.length
    ? await uploadImages(session, imageDataUrls)
    : null;

  return sendCreateRecordRequest(session, text, imageEmbed);
}

async function uploadImages(session, selectedImages) {
  const images = [];

  for (const selectedImage of selectedImages) {
    const image = dataUrlToImage(selectedImage);

    const response = await fetch(
      `${normalizePdsUrl(session.pdsUrl)}/xrpc/com.atproto.repo.uploadBlob`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.accessJwt}`,
          "Content-Type": image.mimeType,
          "Content-Length": String(image.bytes.byteLength)
        },
        body: image.bytes
      }
    );

    if (response.status === 401) {
      throw new Error("Your Bluesky session expired. Try posting again.");
    }

    const data = await readJsonSafely(response);

    if (!response.ok || !data?.blob) {
      throw new Error(data?.message || "Bluesky rejected an image upload.");
    }

    const embedImage = {
      alt: "",
      image: data.blob
    };

    if (
      Number.isInteger(selectedImage.width) &&
      Number.isInteger(selectedImage.height) &&
      selectedImage.width > 0 &&
      selectedImage.height > 0
    ) {
      embedImage.aspectRatio = {
        width: selectedImage.width,
        height: selectedImage.height
      };
    }

    images.push(embedImage);
  }

  return {
    $type: "app.bsky.embed.images",
    images
  };
}

async function sendCreateRecordRequest(session, text, imageEmbed) {
  const record = {
    $type: "app.bsky.feed.post",
    text,
    createdAt: new Date().toISOString()
  };

  if (imageEmbed) {
    record.embed = imageEmbed;
  }

  return fetch(
    `${normalizePdsUrl(session.pdsUrl)}/xrpc/com.atproto.repo.createRecord`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.accessJwt}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        repo: session.did,
        collection: "app.bsky.feed.post",
        record
      })
    }
  );
}

async function refreshSession(session) {
  if (!session?.refreshJwt) {
    throw new Error("No refresh token is available. Connect again.");
  }

  const response = await fetch(
    `${normalizePdsUrl(session.pdsUrl)}/xrpc/com.atproto.server.refreshSession`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.refreshJwt}`,
        "Content-Type": "application/json"
      }
    }
  );

  const data = await readJsonSafely(response);

  if (!response.ok) {
    await chrome.storage.local.remove(SESSION_STORAGE_KEY);
    throw new Error(data?.message || "Session refresh failed. Connect again.");
  }

  const refreshedSession = {
    ...session,
    accessJwt: data.accessJwt,
    refreshJwt: data.refreshJwt,
    did: data.did || session.did,
    handle: data.handle || session.handle,
    refreshedAt: new Date().toISOString()
  };

  await chrome.storage.local.set({
    [SESSION_STORAGE_KEY]: refreshedSession
  });

  return refreshedSession;
}

function validatePostInput(text, imageDataUrls) {
  if (!text && imageDataUrls.length === 0) {
    return "Add text or at least one image.";
  }

  if (Array.from(text).length > MAX_BLUESKY_CHARACTERS) {
    return `Bluesky posts must be ${MAX_BLUESKY_CHARACTERS} characters or fewer.`;
  }

  if (imageDataUrls.length > MAX_IMAGES) {
    return `Bluesky posts can include no more than ${MAX_IMAGES} images.`;
  }

  return null;
}

function dataUrlToImage(selectedImage) {
  const dataUrl =
    typeof selectedImage === "string"
      ? selectedImage
      : selectedImage?.dataUrl;

  const declaredMimeType =
    typeof selectedImage === "object"
      ? selectedImage?.mimeType
      : null;

  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl || ""
  );

  if (!match) {
    throw new Error("One selected image is not a supported JPEG, PNG, or WebP.");
  }

  const [, dataUrlMimeType, base64] = match;
  const mimeType = declaredMimeType || dataUrlMimeType;
  const binary = atob(base64);

  const bytes = Uint8Array.from(binary, (character) =>
    character.charCodeAt(0)
  );

  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new Error(
      `Each Bluesky image must be ${MAX_IMAGE_BYTES.toLocaleString()} bytes or smaller.`
    );
  }

  return { mimeType, bytes };
}

async function getSession() {
  const { [SESSION_STORAGE_KEY]: session } =
    await chrome.storage.local.get(SESSION_STORAGE_KEY);

  return session || null;
}

function normalizePdsUrl(pdsUrl) {
  return String(pdsUrl || "https://bsky.social").replace(/\/+$/, "");
}

async function readJsonSafely(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function makePostUrl(handle, uri) {
  const rkey = String(uri || "").split("/").pop();

  if (!handle || !rkey) {
    return null;
  }

  return `https://bsky.app/profile/${handle}/post/${rkey}`;
}