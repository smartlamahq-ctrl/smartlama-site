// SL-012: clips play by themselves, silent and looping, with the same round pause button as smartlama.app.
// Without this script a clip keeps the browser's own controls. With reduced motion on, it waits for the button.
for (const video of document.querySelectorAll("video")) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "clip-button";
  const play = () => video.play().catch(() => {});
  const show = () => {
    button.classList.toggle("paused", video.paused);
    button.setAttribute("aria-label", video.paused ? "Play animation" : "Pause animation");
  };
  button.addEventListener("click", () => (video.paused ? play() : video.pause()));
  video.addEventListener("play", show);
  video.addEventListener("pause", show);
  video.muted = true;
  video.controls = false;
  video.after(button);
  show();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) play();
}
