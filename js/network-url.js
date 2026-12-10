// Shows this site's own network URL in the "For agents" section, wherever it is hosted.
const target = document.querySelector("#network-url");
if (target) {
  const folder = new URL(".", location.href).href.replace(/\/$/, "");
  target.textContent = `${folder}/already_decided`;
}
