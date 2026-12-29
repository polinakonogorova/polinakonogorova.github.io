/* Яндекс Метрика: счётчик и цели, один файл на все страницы. */
(function () {
  var ID = 0; // номер счётчика; пока 0, ничего не загружается и не отправляется
  if (!ID || location.hostname !== 'polinakonogorova.github.io') return; // локальные просмотры не считаем

  window.ym = window.ym || function () { (window.ym.a = window.ym.a || []).push(arguments); };
  window.ym.l = Date.now();
  var tag = document.createElement('script');
  tag.async = true;
  tag.src = 'https://mc.yandex.ru/metrika/tag.js';
  document.head.appendChild(tag);
  window.ym(ID, 'init', { clickmap: true, trackLinks: true, accurateTrackBounce: true, webvisor: true });

  // Цели типа «JavaScript-событие», идентификаторы те же, что в настройках счётчика
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var page = a.pathname.match(/\/cases\/([\w-]+)\.html$/);
    if (a.protocol === 'mailto:') goal('email');
    else if (a.hostname === 't.me') goal('telegram');
    else if (a.closest('.lang')) goal('language', { to: a.hreflang });
    else if (page && a.matches('.case-card, .next')) goal('case_open', { 'case': page[1], from: a.matches('.next') ? 'next' : 'carousel' });
  });
  function goal(name, params) { window.ym(ID, 'reachGoal', name, params); }
})();
