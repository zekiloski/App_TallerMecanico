try {
  if (localStorage.getItem('tema') === 'oscuro') document.documentElement.classList.add('dark');
} catch (e) {}
