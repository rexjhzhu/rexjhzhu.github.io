// The dinosaur walks a short way once, then stands. Clicking it makes it jump.
const dino = document.querySelector(".dino");
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  dino.classList.add("walking");
  dino.addEventListener("animationend", (e) => {
    if (e.animationName === "walk") { dino.classList.remove("walking"); dino.style.left = "240px"; }
    if (e.animationName === "jump") dino.classList.remove("jumping");
  });
}
dino.addEventListener("click", () => dino.classList.add("jumping"));
