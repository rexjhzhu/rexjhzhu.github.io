// The dinosaur walks off the right side and comes back on the left. Clicking it makes it jump.
// It stands still for visitors whose device is set to reduce motion.
const dino = document.querySelector(".dino");
const SPEED = 35; // pixels per second
const setLap = () => dino.style.setProperty("--lap", (dino.parentElement.clientWidth + 44) / SPEED + "s");
setLap();
addEventListener("resize", setLap);
dino.classList.add("walking");
dino.addEventListener("click", () => dino.classList.add("jumping"));
dino.addEventListener("animationend", (e) => { if (e.animationName === "jump") dino.classList.remove("jumping"); });
