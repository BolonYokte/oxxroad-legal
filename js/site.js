/* OxxRoad — interacciones de página: entrada, nav, revelado, magnéticos. */
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer:fine)').matches;

  /* disparo de la entrada del héroe */
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('is-loaded')));

  /* nav sólida al hacer scroll (sin listener de scroll: sentinel + IO) */
  const nav = document.getElementById('nav');
  const sentinel = document.createElement('div');
  sentinel.style.cssText = 'position:absolute;top:0;height:120px;width:1px;pointer-events:none;';
  document.body.prepend(sentinel);
  new IntersectionObserver(([e]) => {
    nav.classList.toggle('is-solid', !e.isIntersecting);
  }).observe(sentinel);

  /* revelado al entrar en pantalla */
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) { e.target.classList.add('in-view'); io.unobserve(e.target); }
    }
  }, { threshold: 0.18, rootMargin: '0px 0px -40px 0px' });
  document.querySelectorAll('[data-reveal]').forEach((el, i) => {
    if (reduce) { el.classList.add('in-view'); return; }
    el.style.transitionDelay = `${(i % 4) * 60}ms`;
    io.observe(el);
  });

  /* botones magnéticos */
  if (!reduce && fine) {
    document.querySelectorAll('[data-magnet]').forEach((b) => {
      b.addEventListener('pointermove', (e) => {
        const r = b.getBoundingClientRect();
        b.style.translate = `${((e.clientX - r.left - r.width / 2) / r.width) * 7}px ${((e.clientY - r.top - r.height / 2) / r.height) * 6}px`;
      });
      b.addEventListener('pointerleave', () => { b.style.translate = '0px 0px'; });
    });
  }

  /* popup "Próximamente": los botones de descarga lo abren (la app aún no está en tiendas) */
  const soon = document.getElementById('soonModal');
  if (soon) {
    const openSoon = () => { soon.hidden = false; document.body.style.overflow = 'hidden'; };
    const closeSoon = () => { soon.hidden = true; document.body.style.overflow = ''; };
    document.querySelectorAll('[data-soon]').forEach((b) =>
      b.addEventListener('click', (e) => { e.preventDefault(); openSoon(); })
    );
    document.getElementById('soonClose')?.addEventListener('click', closeSoon);
    soon.addEventListener('click', (e) => { if (e.target === soon) closeSoon(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !soon.hidden) closeSoon(); });
  }

  /* año del footer */
  const y = document.getElementById('year');
  if (y) y.textContent = new Date().getFullYear();
})();
