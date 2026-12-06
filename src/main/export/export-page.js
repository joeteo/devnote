// 내보낸 문서의 동작: 코드 복사 단추, 목차에서 지금 읽는 곳 표시. 외부 파일을 읽지 않는다.
// 문구는 문서를 만들 때 넣은 것을 읽는다(단추 글자, <html data-copied-label>).
(function () {
  const copiedLabel = document.documentElement.dataset.copiedLabel || "";
  for (const button of document.querySelectorAll(".code-block-copy")) {
    const label = button.querySelector("span");
    const copyLabel = label.textContent;
    button.addEventListener("click", function () {
      const code = button.closest(".code-block").querySelector("pre").innerText;
      const done = function () {
        label.textContent = copiedLabel;
        setTimeout(function () {
          label.textContent = copyLabel;
        }, 1500);
      };
      if (navigator.clipboard) navigator.clipboard.writeText(code).then(done, function () {});
    });
  }

  const links = Array.from(document.querySelectorAll(".export-toc .toc-item"));
  if (links.length === 0) return;
  const targets = links
    .map(function (link) {
      return { link: link, target: document.getElementById(decodeURIComponent(link.getAttribute("href").slice(1))) };
    })
    .filter(function (entry) {
      return entry.target !== null;
    });
  let current = null;
  const update = function () {
    let active = targets[0];
    for (const entry of targets) {
      if (entry.target.getBoundingClientRect().top - 80 <= 0) active = entry;
      else break;
    }
    if (active === current) return;
    if (current) current.link.classList.remove("active");
    current = active;
    if (current) {
      current.link.classList.add("active");
      current.link.scrollIntoView({ block: "nearest" });
    }
  };
  document.addEventListener("scroll", update, { passive: true });
  update();
})();
