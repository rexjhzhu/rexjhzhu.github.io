// Shows only the projects that have the chosen skill. The choice is kept in the address, so it can be shared.
const bar = document.querySelector(".filters");
const buttons = [...bar.querySelectorAll("button")];
const cards = [...document.querySelectorAll(".card")];

function show(tag) {
  if (!buttons.some((b) => b.dataset.tag === tag)) tag = "";
  let shown = 0;
  for (const c of cards) {
    c.hidden = tag !== "" && !c.dataset.tags.split("|").includes(tag);
    if (!c.hidden) shown++;
  }
  for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.tag === tag));
  document.getElementById("count").textContent = shown + (shown === 1 ? " project shown" : " projects shown");
}

bar.hidden = false;
bar.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  history.replaceState(null, "", b.dataset.tag ? "?tag=" + encodeURIComponent(b.dataset.tag) : location.pathname);
  show(b.dataset.tag);
});
show(new URLSearchParams(location.search).get("tag") || "");
