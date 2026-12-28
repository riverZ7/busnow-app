const splash = document.getElementById('splash');
if (splash) {
  const hide = () => setTimeout(() => splash.classList.add('gone'), 350);
  if (document.readyState === 'complete') hide();
  else window.addEventListener('load', hide, { once: true });
}
