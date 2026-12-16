// A small spring, used for things people can grab or reverse while they are moving.
//
// Unlike a CSS animation, a spring always starts from where the thing is now and from
// how fast it is already moving. That is why it can be stopped or turned around at any time.
//
//   damping   1 = settles without bouncing, 0.8 = a small bounce
//   response  roughly how many seconds it takes to arrive
//
// draw(value) is called whenever the value changes.
function makeSpring(value, draw) {
  let target = value;
  let velocity = 0; // change per second
  let stiffness = 0;
  let friction = 0;
  let frame = 0; // 0 means "not moving"
  let lastTime = 0;

  function step(now) {
    let time = Math.min(Math.max(now - lastTime, 0), 64) / 1000;
    lastTime = now;
    // Many tiny steps keep the spring accurate on slow and fast screens.
    while (time > 0) {
      const slice = Math.min(time, 0.004);
      velocity += (stiffness * (target - value) - friction * velocity) * slice;
      value += velocity * slice;
      time -= slice;
    }
    const arrived = Math.abs(target - value) < 0.001 && Math.abs(velocity) < 0.01;
    if (arrived) {
      value = target;
      velocity = 0;
    }
    frame = arrived ? 0 : requestAnimationFrame(step);
    draw(value);
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    velocity = 0;
  }

  // Move there immediately.
  function set(next) {
    stop();
    value = target = next;
    draw(value);
  }

  // Move there with a spring. startVelocity continues the speed of a finger.
  function moveTo(next, { damping = 1, response = 0.4, startVelocity = velocity } = {}) {
    if (reducedMotion()) return set(next);
    target = next;
    velocity = startVelocity;
    stiffness = (2 * Math.PI / response) ** 2;
    friction = (4 * Math.PI * damping) / response;
    if (!frame) {
      lastTime = performance.now();
      frame = requestAnimationFrame(step);
    }
  }

  return { set, stop, moveTo, getValue: () => value, isMoving: () => frame !== 0 };
}

// How fast a finger moved sideways during the last 0.1 seconds, in pixels per second.
// points is a list such as { x: 120, time: 3000 }, oldest first.
function fingerSpeed(points, now) {
  const recent = points.filter((point) => now - point.time < 100);
  if (recent.length < 2) return 0; // the finger had stopped
  return (recent.at(-1).x - recent[0].x) / (Math.max(now - recent[0].time, 1) / 1000);
}
