import {
  BLUESKY_MAX_CHARACTERS,
  MAX_IMAGES,
  countTextCharacters,
  validateImageFiles,
  validateText
} from "../shared/validation.js";

import { MESSAGE_TYPES } from "../shared/messages.js";

const draftText = document.querySelector("#draft-text");
const characterCount = document.querySelector("#character-count");
const imagePicker = document.querySelector("#image-picker");
const imagePreview = document.querySelector("#image-preview");
const postButton = document.querySelector("#post-button");
const resultMessage = document.querySelector("#result-message");
const emptyState = document.querySelector("#empty-state");
const draftSection = document.querySelector("#draft-section");
const connectionStatus = document.querySelector("#connection-status");
const connectButton = document.querySelector("#connect-button");
const logoutButton = document.querySelector("#logout-button");

// app password implementation
const loginSection = document.querySelector("#login-section");
const connectedSection = document.querySelector("#connected-section");
const handleInput = document.querySelector("#bluesky-handle");
const appPasswordInput = document.querySelector("#bluesky-app-password");
const connectedAccount = document.querySelector("#connected-account");

let selectedImageDataUrls = [];

document.addEventListener("DOMContentLoaded", loadPopup);
draftText.addEventListener("input", updateCharacterCount);
imagePicker.addEventListener("change", handleImageSelection);
postButton.addEventListener("click", postToBluesky);
connectButton.addEventListener("click", connectBluesky);
logoutButton.addEventListener("click", logoutBluesky);

async function loadPopup() {
  const { blueskySession } = await chrome.storage.local.get("blueskySession");

  if (blueskySession?.accessJwt && blueskySession?.handle) {
    connectionStatus.textContent =
      `Bluesky connected as @${blueskySession.handle}`;

    connectedAccount.textContent =
      `Connected as @${blueskySession.handle}`;

    loginSection.hidden = true;
    connectedSection.hidden = false;
  } else {
    connectionStatus.textContent = "Bluesky not connected";

    loginSection.hidden = false;
    connectedSection.hidden = true;
  }

  const response = await chrome.runtime.sendMessage({
    type: MESSAGE_TYPES.GET_DRAFT
  });

  if (!response?.ok) {
    throw new Error(response?.error || "Could not retrieve the saved draft.");
  }

  const draft = response.draft;

  if (!draft) {
    emptyState.hidden = false;
    draftSection.hidden = true;
    return;
  }

  emptyState.hidden = true;
  draftSection.hidden = false;

  draftText.value = draft.text || "";

  selectedImageDataUrls = Array.isArray(draft.imageDataUrls)
    ? draft.imageDataUrls
    : [];

  updateCharacterCount();
  renderImagePreviews();
}

function updateCharacterCount() {
  characterCount.textContent =
  `${countTextCharacters(draftText.value)} / ${BLUESKY_MAX_CHARACTERS}`;
  characterCount.classList.toggle("over-limit", draftText.value.length > 300);
}

async function handleImageSelection(event) {
  const files = [...event.target.files];
  const validation = validateImageFiles(files);

  if (!validation.valid) {
    setResult(validation.errors.join(" "), "error");
    imagePicker.value = "";
    return;
  }

  try {
    const images = await Promise.all(
      files.map(async (file) => {
        const dataUrl = await readFileAsDataUrl(file);
        const { width, height } = await getImageDimensions(dataUrl);

        return {
          dataUrl,
          mimeType: file.type,
          width,
          height
        };
      })
    );

    selectedImageDataUrls = images;

    renderImagePreviews();

    const response = await chrome.runtime.sendMessage({
      type: MESSAGE_TYPES.SAVE_DRAFT_IMAGES,
      payload: { imageDataUrls: selectedImageDataUrls }
    });

    if (!response?.ok) {
      throw new Error(response?.error || "Could not save selected images.");
    }

    setResult("Images selected for Bluesky.", "success");
  } catch (error) {
    console.error("Could not handle selected images:", error);
    setResult(error.message || "Could not load selected images.", "error");
  }
}

function getImageDimensions(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();

    image.onload = () => {
      resolve({
        width: image.naturalWidth,
        height: image.naturalHeight
      });
    };

    image.onerror = () => {
      reject(new Error("Could not read the selected image dimensions."));
    };

    image.src = dataUrl;
  });
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function renderImagePreviews() {
  imagePreview.replaceChildren();

  selectedImageDataUrls.forEach((selectedImage, index) => {
    const image = document.createElement("img");
    image.src = selectedImage.dataUrl;
    image.alt = `Selected image ${index + 1}`;
    imagePreview.appendChild(image);
  });
}

async function postToBluesky() {
  const hasImages = selectedImageDataUrls.length > 0;

  const textValidation = validateText(draftText.value, {
    required: !hasImages
  });

  if (!textValidation.valid) {
    setResult(textValidation.errors.join(" "), "error");
    return;
  }

  postButton.disabled = true;
  setResult("Uploading images and posting to Bluesky...", "working");

  try {
    const response = await chrome.runtime.sendMessage({
      type: MESSAGE_TYPES.POST_TO_BLUESKY
    });

    if (response?.ok) {
      setResult("Posted to Bluesky.", "success");

      if (response.postUrl) {
        const link = document.createElement("a");
        link.href = response.postUrl;
        link.target = "_blank";
        link.rel = "noreferrer";
        link.textContent = "View post on Bluesky";

        resultMessage.replaceChildren(
          document.createTextNode("Posted to Bluesky. "),
          link
        );
      }

      return;
    }

    setResult(response?.error || "Posting failed.", "error");
  } catch (error) {
    console.error("Bluesky post failed:", error);
    setResult(error.message || "Posting failed.", "error");
  } finally {
    postButton.disabled = false;
  }
}

async function connectBluesky() {
  const identifier = handleInput.value.trim();
  const password = appPasswordInput.value;

  if (!identifier || !password) {
    setResult("Enter a Bluesky handle and app password.", "error");
    return;
  }

  connectButton.disabled = true;
  setResult("Connecting to Bluesky...", "working");

  try {
    const response = await chrome.runtime.sendMessage({
      type: "LOGIN_WITH_APP_PASSWORD",
      payload: { identifier, password }
    });

    appPasswordInput.value = "";

    if (!response?.ok) {
      throw new Error(response?.error || "Could not connect to Bluesky.");
    }

    connectionStatus.textContent = `Bluesky connected as @${response.handle}`;
    connectedAccount.textContent = `Connected as @${response.handle}`;
    loginSection.hidden = true;
    connectedSection.hidden = false;

    setResult("Bluesky account connected.", "success");
  } catch (error) {
    console.error("Bluesky connection failed:", error);
    appPasswordInput.value = "";
    setResult(error.message || "Could not connect to Bluesky.", "error");
  } finally {
    connectButton.disabled = false;
  }
}

async function logoutBluesky() {
  await chrome.runtime.sendMessage({
    type: "LOGOUT_BLUESKY"
  });

  connectionStatus.textContent = "Bluesky not connected";
  connectedAccount.textContent = "";
  loginSection.hidden = false;
  connectedSection.hidden = true;

  setResult("Bluesky account disconnected.", "success");
}

function setResult(message, type) {
  resultMessage.textContent = message;
  resultMessage.dataset.type = type;
}