/* Small motes for the title screen. Do not animate behind the play modes. */
(() => {
  const canvas = document.getElementById('particle-canvas');
  const intro = document.getElementById('intro-screen');
  if (!canvas || !intro) return;

  const ctx = canvas.getContext('2d');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const particles = Array.from({length: 62}, () => ({
    x: Math.random(), y: Math.random(),
    radius: .6 + Math.random() * 1.4,
    drift: (Math.random() - .5) * 10,
    rise: 5 + Math.random() * 12,
    color: Math.random() < .65 ? '#ffe499' : '#9effd5',
  }));
  let visible = false, frame = 0, last = 0;
  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (now - last < 1000 / 30) return;
    const dt = Math.min((now - last) / 1000, .1);
    last = now;
    const {width, height} = canvas;
    ctx.clearRect(0, 0, width, height);
    for (const p of particles) {
      p.x = (p.x + 1 + p.drift * dt / width) % 1;
      p.y = (p.y + 1 - p.rise * dt / height) % 1;
      ctx.beginPath();
      ctx.arc(p.x * width, p.y * height, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
    }
  }
  function update() {
    cancelAnimationFrame(frame);
    canvas.hidden = !visible || document.hidden || reduceMotion.matches;
    if (canvas.hidden) return;
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    frame = requestAnimationFrame(draw);
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  }).observe(intro);
  window.addEventListener('resize', update);
  document.addEventListener('visibilitychange', update);
  reduceMotion.addEventListener('change', update);
})();
