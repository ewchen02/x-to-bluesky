const BUTTON_CLASS = "x2b-send-button";
const STATUS_CLASS = "x2b-status";
const COMPOSER_SELECTOR = '[data-testid="tweetTextarea_0"]';

function getDraftText(composer) {
  return (composer.innerText || composer.textContent || "").trim();
}

function makeButton() {
  const button = document.createElement("button");
  button.type = "button";
  button.className = BUTTON_CLASS;
  button.textContent = "Send to Bluesky";

  button.addEventListener("click", async () => {
    const composer = document.querySelector(COMPOSER_SELECTOR);
    const text = composer ? getDraftText(composer) : "";

    if (!text) {
      showStatus("Write some text first.", "error");
      return;
    }

    button.disabled = true;
    showStatus("Opening Bluesky preview...", "working");

    const response = await chrome.runtime.sendMessage({
      type: "X_DRAFT_CAPTURED",
      payload: { text }
    });

    if (response?.ok) {
      showStatus("Open the extension popup to add images and post.", "success");
    } else {
      showStatus(response?.error || "Could not save draft.", "error");
    }

    button.disabled = false;
  });

  return button;
}

function showStatus(message, type) {
  let status = document.querySelector(`.${STATUS_CLASS}`);

  if (!status) {
    status = document.createElement("span");
    status.className = STATUS_CLASS;
    document.body.appendChild(status);
  }

  status.textContent = message;
  status.dataset.type = type;

  window.setTimeout(() => {
    status?.remove();
  }, 5000);
}

function injectButton() {
  const composer = document.querySelector(COMPOSER_SELECTOR);

  if (!composer || document.querySelector(`.${BUTTON_CLASS}`)) {
    return;
  }

  const toolbar = composer.closest('[data-testid="toolBar"]')
    || composer.parentElement?.parentElement;

  if (!toolbar) {
    return;
  }

  toolbar.appendChild(makeButton());
}

const observer = new MutationObserver(injectButton);
observer.observe(document.documentElement, {
  childList: true,
  subtree: true
});

injectButton();