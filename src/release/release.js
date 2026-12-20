// Swap the cover for the real player only when someone presses play, so the page stays fast.
const screen = document.querySelector("[data-video]");
screen?.querySelector("button").addEventListener("click", (event) => {
  const frame = document.createElement("iframe");
  frame.src = `https://www.youtube-nocookie.com/embed/${screen.dataset.video}?autoplay=1&rel=0&playsinline=1`;
  frame.title = event.currentTarget.getAttribute("aria-label").replace(/^Play /, "");
  frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
  frame.allowFullscreen = true;
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  screen.replaceChildren(frame);
  frame.focus();
});

const share = document.querySelector("[data-share]");
if (share) {
  const note = share.querySelector("[data-share-note]");
  share.hidden = false;
  share.addEventListener("click", async () => {
    const link = document.querySelector("link[rel=canonical]").href;
    try {
      if (navigator.share) await navigator.share({ title: document.title, url: link });
      else {
        await navigator.clipboard.writeText(link);
        note.textContent = "Link copied";
      }
    } catch (error) {
      if (error.name !== "AbortError") note.textContent = link;
    }
  });
}

// "Coming soon" pages open by themselves once the upload is found.
if (document.body.dataset.waiting === "true") {
  const check = async () => {
    if (document.hidden) return;
    const reply = await fetch(`/api/releases/${document.body.dataset.slug}/live`).catch(() => null);
    if (reply?.ok && (await reply.json()).live) location.reload();
  };
  setInterval(check, 10_000);
}

// Right after an upload YouTube only has a small cover. Use the sharp one as soon as it exists.
const cover = screen?.querySelector("img");
if (cover?.src.endsWith("/hqdefault.jpg")) {
  const sharp = new Image();
  sharp.onload = () => {
    if (sharp.naturalWidth > 480) cover.src = sharp.src;
  };
  sharp.src = cover.src.replace("hqdefault", "maxresdefault");
}
