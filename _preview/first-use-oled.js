(() => {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  for (const figure of document.querySelectorAll(".first-use-board")) {
    let animations = [];
    figure.addEventListener("cal-step-render", () => {
      for (const animation of animations) animation.cancel();
      if (reducedMotion.matches) return;
      const marks = [...figure.querySelectorAll(".cal-board-mark")].filter(mark => mark.getClientRects().length);
      const targets = marks.length ? marks : [figure.querySelector(".first-use-oled-closeup")];
      animations = targets.map(target => target.animate(
        [{ opacity: .55 }, { opacity: 1, offset: .35 }, { opacity: .7, offset: .65 }, { opacity: 1 }],
        { duration: 1000, easing: "ease-in-out" }
      ));
    });
  }
})();
