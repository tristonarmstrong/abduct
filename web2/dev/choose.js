// Only for the scene `choose` of the mock: pastes a link to a pull request as soon as the page is ready.
const url = "https://github.com/acme/website/pull/318";
const wait = setInterval(() => {
  if (!document.documentElement.dataset.stage || document.getElementById("home").hidden) return;
  clearInterval(wait); history.replaceState(null, "", "/");
  const data = new DataTransfer(); data.setData("text/plain", url); document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
}, 100);
