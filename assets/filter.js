// Shows the projects that match the chosen circle, overlap or skill.
// The choice is kept in the address, so it can be shared, and Back works.
import { drawMap } from "/assets/map.js";

const map = drawMap(document.querySelector(".map"));
const bar = document.querySelector(".filters");
const buttons = [...bar.querySelectorAll("button")];
const cards = [...document.querySelectorAll(".card")];
const heading = document.getElementById("showing");

function show() {
  const query = new URLSearchParams(location.search);
  const known = (id) => map?.areas.find((a) => a.id === id);
  let ids = (query.get("area") || "").split(",").filter(known);
  const tag = ids.length ? "" : buttons.find((b) => b.dataset.tag === query.get("tag"))?.dataset.tag || "";

  let shown = 0;
  for (const c of cards) {
    const areas = c.dataset.areas.split("|"), skills = c.dataset.tags.split("|");
    c.hidden = !(ids.every((id) => areas.includes(id)) && (!tag || skills.includes(tag)));
    if (!c.hidden) shown++;
  }
  const what = ids.length ? ids.map((id) => known(id).name).join(" + ") : tag || "All projects";
  heading.textContent = `${what} (${shown})`;
  document.getElementById("covers").textContent = ids.length === 1 ? known(ids[0]).covers || "" : "";
  document.getElementById("all").hidden = !ids.length && !tag;
  for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.tag === tag));
  if (tag) bar.parentElement.open = true;
  map?.select(ids);
}
function go(address) {
  history.pushState(null, "", address);
  show();
  // On a phone the list is below the map, so bring it into view.
  if (heading.getBoundingClientRect().top > innerHeight * 0.7)
    heading.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

map?.svg.addEventListener("click", (e) => {
  const link = e.target.closest("a");
  if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  go(link.hasAttribute("aria-current") ? location.pathname : link.getAttribute("href")); // picking it again clears it
});
bar.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b) go(b.getAttribute("aria-pressed") === "true" ? location.pathname : "?tag=" + encodeURIComponent(b.dataset.tag));
});
document.getElementById("all").addEventListener("click", () => { go(location.pathname); heading.tabIndex = -1; heading.focus(); });
addEventListener("popstate", show);
show();
