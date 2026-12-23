export const BLUESKY_MAX_CHARACTERS = 300;
export const MAX_IMAGES = 4;

const SUPPORTED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp"
]);

export function countTextCharacters(text = "") {
  return Array.from(text).length;
}

export function validateText(text, { required = true } = {}) {
  const normalizedText = typeof text === "string" ? text.trim() : "";
  const characterCount = countTextCharacters(normalizedText);
  const errors = [];

  if (required && !normalizedText) {
    errors.push("Enter post text before publishing.");
  }

  if (characterCount > BLUESKY_MAX_CHARACTERS) {
    errors.push(
      `Bluesky posts must be ${BLUESKY_MAX_CHARACTERS} characters or fewer.`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    text: normalizedText,
    characterCount
  };
}

export function validateImageFiles(files = []) {
  const fileList = Array.from(files);
  const errors = [];

  if (fileList.length > MAX_IMAGES) {
    errors.push(`Choose no more than ${MAX_IMAGES} images.`);
  }

  fileList.forEach((file) => {
    if (!SUPPORTED_IMAGE_TYPES.has(file.type)) {
      errors.push(
        `${file.name || "Selected file"} must be a JPEG, PNG, or WebP image.`
      );
    }
  });

  return {
    valid: errors.length === 0,
    errors,
    files: fileList
  };
}

export function validateImageDataUrls(imageDataUrls = []) {
  const images = Array.isArray(imageDataUrls) ? imageDataUrls : [];
  const errors = [];

  if (images.length > MAX_IMAGES) {
    errors.push(`Choose no more than ${MAX_IMAGES} images.`);
  }

  images.forEach((image, index) => {
    const dataUrl =
      typeof image === "string"
        ? image
        : image?.dataUrl;

    if (
      typeof dataUrl !== "string" ||
      !dataUrl.startsWith("data:image/")
    ) {
      errors.push(`Image ${index + 1} is not valid image data.`);
    }
  });

  return {
    valid: errors.length === 0,
    errors,
    imageDataUrls: images
  };
}

export function validateDraft(draft = {}) {
  const imageDataUrls = Array.isArray(draft.imageDataUrls)
    ? draft.imageDataUrls
    : [];

  const hasImages = imageDataUrls.length > 0;

  const textCheck = validateText(draft.text, {
    required: !hasImages
  });

  const imageCheck = validateImageDataUrls(imageDataUrls);

  return {
    valid: textCheck.valid && imageCheck.valid,
    errors: [...textCheck.errors, ...imageCheck.errors],
    text: textCheck.text,
    characterCount: textCheck.characterCount,
    imageDataUrls: imageCheck.imageDataUrls
  };
}