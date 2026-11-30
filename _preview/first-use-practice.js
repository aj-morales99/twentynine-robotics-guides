(() => {
  const commands = {
    "drive-forward": ["Forward", 1, 1],
    "drive-reverse": ["Reverse", -1, -1],
    "drive-left": ["Turn left", -1, 1],
    "drive-right": ["Turn right", 1, -1],
  };

  for (const figure of document.querySelectorAll("[data-first-use-practice]")) {
    figure.addEventListener("cal-step-render", ({ detail: { index, scene: name } }) => {
      const number = figure.querySelector("[data-first-use-step]");
      if (number) number.textContent = "Step " + (index + 1);
      const command = commands[name];
      if (!command) return;
      const [title, left, right] = command;
      const scene = figure.querySelector("[data-cal-scene]");
      scene.querySelector(".cal-wheel-outline")?.remove();
      const description = [left, right].map(direction => direction > 0 ? "forward" : "reverse");
      const accessibleTitle = title + ". Left wheel " + description[0] + ", right wheel " +
        description[1] + ". Both stop after the control returns to neutral.";
      scene.setAttribute("aria-label", accessibleTitle);
      figure.querySelector("[data-scene-title]").textContent = "On the stand · " + title;

      [left, right].forEach((direction, index) => {
        const wheelX = index === 0 ? -75 : 75;
        const arrowX = index === 0 ? -116 : 116;
        const clipId = figure.id + "-tread-" + index;
        scene.insertAdjacentHTML("beforeend", `
          <clipPath id="${clipId}"><rect x="${wheelX - 12}" y="-22" width="24" height="44" rx="4"/></clipPath>
          <rect class="cal-wheel-outline" x="${wheelX - 18}" y="-27" width="36" height="54" rx="7"/>
          <g clip-path="url(#${clipId})">
            <path class="first-use-wheel-spin" style="--wheel-direction: ${direction}"
              d="M${wheelX - 5} -28h10 M${wheelX - 5} -14h10 M${wheelX - 5} 0h10 M${wheelX - 5} 14h10 M${wheelX - 5} 28h10"/>
          </g>
          <path class="first-use-wheel-arrow" transform="translate(${arrowX} 0) scale(1 ${direction})"
            d="M0 23V-23m-7 8 7-8 7 8"/>
          <text x="${arrowX}" y="47" text-anchor="middle">${index === 0 ? "Left" : "Right"}</text>
          <text x="${arrowX}" y="66" text-anchor="middle">${description[index]}</text>`);
      });
      scene.insertAdjacentHTML("beforeend", `
        <text class="first-use-wheel-stopped" y="134" text-anchor="middle">Neutral · Both wheels stopped</text>`);
    });
  }

  const placement = document.querySelector("[data-first-use-arena]");
  if (placement) {
    window.renderCalRobotScene(placement, "line-black");
    const label = "Example placement · Robot is powered off";
    placement.querySelector("[data-scene-title]").textContent = label;
    placement.querySelector("[data-cal-scene]").setAttribute("aria-label",
      "Example only. A stationary, powered-off robot is placed inside the white boundary.");
  }
})();
