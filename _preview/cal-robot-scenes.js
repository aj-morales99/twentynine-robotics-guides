(() => {
  const { outer, inner, robot, drawRobot, boundaryPlacement, line } = window.ArenaLab;
  const upright = { x: 0, y: 0, theta: -Math.PI / 2 };
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  function showRobot(scene, content, pose, hit = 0, extra = "") {
    scene.innerHTML = content + '<g data-scene-robot></g>' + extra;
    const body = scene.querySelector("[data-scene-robot]");
    robot(body);
    drawRobot(body, pose, hit);
    return body;
  }

  function showPlacement(scene, mask) {
    const pose = mask ? boundaryPlacement("circle", mask) : { ...upright, y: -396 };
    scene.setAttribute("viewBox", "-235 " + (pose.y - 180) + " 470 330");
    showRobot(scene, '<circle fill="#eeeae5" r="' + outer + '"/><circle fill="#17191d" r="' + inner + '"/>', pose, line(pose, "circle"));
    const location = ["Both sensors over black", "Left sensor over white", "Right sensor over white", "Both sensors over white"][mask];
    return location;
  }

  function showStand(scene, selected, spinning) {
    const left = selected === "left";
    const x = left ? -75 : 75;
    const support = '<rect x="-55" y="-91" width="110" height="172" rx="9" fill="#6f6761"/>' +
      '<path d="M-53 70h106" stroke="#b5a89e" stroke-width="3"/>';
    const wheel = selected
      ? '<rect class="cal-wheel-outline" x="' + (x - 19) + '" y="-30" width="38" height="60" rx="8"/>' +
        (spinning ? '<path class="cal-wheel-motion" d="M' + (x + (left ? -31 : 31)) + ' 25v-53m-8 9 8-9 8 9"/>' : "")
      : "";
    showRobot(scene, support, upright, 0, wheel + '<text y="111" text-anchor="middle">Wheels clear of the ground</text>');
    return spinning ? "Left wheel turning forward" : selected ? (left ? "Left wheel selected" : "Right wheel selected") : "Robot on a stand";
  }

  function showTarget(scene, near) {
    const x = near ? 85 : 123;
    const y = near ? -146 : -207;
    scene.setAttribute("viewBox", "-190 -251 380 360");
    const target = '<path d="M48 -103L' + x + ' ' + y + '" fill="none" stroke="#8fb9dd" stroke-width="2" stroke-dasharray="6 5"/>' +
      '<rect x="' + (x - 25) + '" y="' + (y - 14) + '" width="50" height="26" rx="3" fill="#a87855"/>' +
      '<text x="' + x + '" y="' + (y - 23) + '" text-anchor="middle">Test box</text>';
    showRobot(scene, target, upright);
    return near ? "Move the box closer" : "Place a box in front of one sensor";
  }

  function showDrift(scene, kind, id) {
    const endX = kind === "left" ? -126 : kind === "right" ? 126 : 0;
    const path = "M0 116 C0 52 " + endX * .72 + " -46 " + endX + " -101";
    const marker = id + "-arrow";
    scene.setAttribute("viewBox", "-220 -195 440 345");
    scene.innerHTML = '<defs><marker id="' + marker +
      '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M1 1L9 5 1 9" fill="none" stroke="#f4b5b8" stroke-width="2"/></marker></defs>' +
      '<path d="M0 117V-133" fill="none" stroke="#767477" stroke-width="2" stroke-dasharray="6 7"/>' +
      '<path data-run-path d="' + path + '" fill="none" stroke="#f4b5b8" stroke-width="4" marker-end="url(#' + marker + ')"/>' +
      '<circle cy="116" r="6" fill="#fff"/><text x="69" y="126">Start</text><g data-run><g data-scene-robot></g></g>';
    const body = scene.querySelector("[data-scene-robot]");
    robot(body);
    body.setAttribute("transform", "rotate(90) scale(.55)");
    const run = scene.querySelector("[data-run]");
    run.setAttribute("transform", "translate(" + endX + ",-101) rotate(" + (kind === "left" ? -130 : kind === "right" ? -50 : -90) + ")");
    if (!still.matches && !window.captureGuideClips) {
      const motion = document.createElementNS("http://www.w3.org/2000/svg", "animateMotion");
      for (const [name, value] of Object.entries({ path, dur: "1.65s", rotate: "auto", fill: "freeze", begin: "indefinite" })) {
        motion.setAttribute(name, value);
      }
      run.removeAttribute("transform");
      run.append(motion);
      motion.beginElement();
    }
    return kind === "straight" ? "Straight after correction" : "Robot pulls " + kind;
  }

  window.renderCalRobotScene = (figure, name) => {
    const scene = figure.querySelector("[data-cal-scene]");
    scene.setAttribute("viewBox", "-215 -165 430 310");
    let title;
    if (name.startsWith("line-")) {
      title = showPlacement(scene, { black: 0, left: 1, right: 2, both: 3 }[name.slice(5)]);
    } else if (name.startsWith("drift-")) {
      title = showDrift(scene, name.slice(6), figure.id);
    } else if (name.startsWith("distance")) {
      title = showTarget(scene, name === "distance-near");
    } else {
      title = showStand(scene, name.split("-")[1], name === "pulse-left");
    }
    figure.querySelector("[data-scene-title]").textContent = title;
    scene.setAttribute("aria-label", title);
  };
})();

