(() => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const play = (image, replay = false) => {
    const url = new URL(image.dataset.src, document.baseURI);
    if (replay) url.searchParams.set('replay', performance.now().toFixed(0));
    image.src = url.href;
  };
  const observer = new IntersectionObserver((entries) => {
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      if (!reducedMotion.matches) play(target);
    }
  }, {threshold: 0.5});
  for (const card of document.querySelectorAll('.mode-motion')) {
    if (card.dataset.ready) continue;
    card.dataset.ready = 'true';
    const image = card.querySelector('img');
    observer.observe(image);
    card.querySelector('button').addEventListener('click', () => {
      observer.unobserve(image);
      play(image, true);
    });
  }

  const frame = document.querySelector('.mode-arena-frame');
  if (!frame || frame.dataset.ready) return;
  frame.dataset.ready = 'true';
  const guide = document.documentElement;
  const attach = () => {
    const child = frame.contentDocument;
    const content = child?.querySelector('main');
    if (!content) return;
    const applyTheme = () => {
      child.documentElement.dataset.theme = guide.classList.contains('dark') ||
        guide.dataset.theme === 'dark' ? 'dark' : 'light';
    };
    applyTheme();
    const theme = new MutationObserver(applyTheme);
    theme.observe(guide, {attributes: true, attributeFilter: ['class', 'data-theme']});
    const size = new ResizeObserver(() => {
      if (frame.isConnected) frame.style.height = `${Math.ceil(content.getBoundingClientRect().height) + 2}px`;
      else size.disconnect();
    });
    size.observe(content);
    const unload = new MutationObserver(() => {
      if (frame.isConnected) return;
      theme.disconnect();
      size.disconnect();
      unload.disconnect();
    });
    unload.observe(document.body, {childList: true, subtree: true});
  };
  if (frame.contentDocument?.readyState === 'complete' && frame.contentDocument.querySelector('main')) attach();
  else frame.addEventListener('load', attach, {once: true});
})();
