/* Поведение сайта: звук, меню, бегущая строка, карусель, маскот, загрузка. Без библиотек. */
(function () {
  // Тексты, которые ставит скрипт, на языке страницы
  var T = document.documentElement.lang === 'en'
    ? { play: 'Resume the ticker', pause: 'Pause the ticker', of: ' of ', soon: ', case study coming soon', soonTitle: 'Case study coming soon: ', open: 'Open case: ', glyphs: 'Case 1' }
    : { play: 'Запустить строку', pause: 'Остановить строку', of: ' из ', soon: ', страница кейса готовится', soonTitle: 'Страница кейса готовится: ', open: 'Открыть кейс: ', glyphs: 'Кейс 1' };
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  var soundOn = false, muted = false; // muted: посетитель сам выключил звук
  var base = document.currentScript.src;
  var click = new Audio(new URL('../sounds/switch.wav', base)); // кнопка «Звук» и пробуждение маскота на загрузке
  click.preload = 'auto';
  function playClick() { click.currentTime = 0; return click.play(); }

  // Шорох при перелистывании кейсов. Звучит только при включённом звуке; новый обрывает прежний.
  var audio = null, swish = null, playing = null;
  function wake() { // контекст можно включить только во время действия посетителя
    if (!soundOn) return;
    if (!audio) {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      fetch(new URL('../sounds/flip.wav', base)).then(function (r) { return r.arrayBuffer(); })
        .then(function (b) { audio.decodeAudioData(b, function (d) { swish = d; }); }).catch(function () {});
    }
    if (audio.state !== 'running') audio.resume().catch(function () {});
  }
  ['pointerdown', 'click', 'keydown'].forEach(function (e) { document.addEventListener(e, wake); });
  function swipe() {
    if (!soundOn || !swish || audio.state !== 'running') return;
    var t = audio.currentTime;
    if (playing) { playing.gain.gain.setTargetAtTime(0, t, 0.008); playing.source.stop(t + 0.05); }
    playing = { source: audio.createBufferSource(), gain: audio.createGain() };
    playing.source.buffer = swish;
    playing.source.connect(playing.gain); playing.gain.connect(audio.destination);
    playing.source.start(t);
  }

  // Выбор хранится до закрытия вкладки, чтобы звук не пропадал при переходе в кейс.
  function setSound(on) {
    soundOn = on; muted = !on;
    try { sessionStorage.setItem('sound', on ? 'on' : 'off'); } catch (e) {}
    document.querySelectorAll('[data-sound]').forEach(function (b) { b.setAttribute('aria-pressed', on); });
  }
  function sound(el) {
    el.addEventListener('click', function () {
      setSound(!soundOn);
      playClick().catch(function () {}); // звучит и при включении, и при выключении
    });
  }

  function menu(btn) {
    var panel = document.querySelector('dialog.menu');
    if (!panel) return;
    btn.addEventListener('click', function () { panel.showModal(); });
    panel.addEventListener('click', function (e) { if (e.target === panel || e.target.closest('a, .menu-close')) panel.close(); });
  }

  function marquee(el) {
    var track = el.querySelector('.marquee-track'), list = track.firstElementChild;
    // Две одинаковые половины, каждая не уже 3 повторов: строка не рвётся на широком экране.
    for (var i = 0; i < 5; i++) {
      var copy = list.cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      track.appendChild(copy);
    }
    var btn = el.querySelector('.marquee-stop button');
    btn.addEventListener('click', function () {
      var paused = el.classList.toggle('is-paused');
      btn.setAttribute('aria-label', paused ? T.play : T.pause);
      btn.blur();
    });
  }

  // Один холст WebGL с одной программой. Вернёт null, если браузер не умеет.
  function shader(canvas, source, names, attrs) {
    var gl = canvas.getContext('webgl', Object.assign({ premultipliedAlpha: true, antialias: false }, attrs));
    if (!gl) return null;
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'], [gl.FRAGMENT_SHADER, source]].forEach(function (s) {
      var o = gl.createShader(s[0]);
      gl.shaderSource(o, s[1]); gl.compileShader(o); gl.attachShader(p, o);
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var a = gl.getAttribLocation(p, 'a');
    gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    var u = {};
    names.forEach(function (n) { u[n] = gl.getUniformLocation(p, n); });
    return { gl: gl, u: u };
  }

  // Карусель: в центре ровная карточка, соседние вытягиваются к краям экрана, как за стеклом.
  // d это место карточки относительно центра: 0 в центре, 1 справа, -1 слева.
  var LENS = [
    'precision highp float;',
    'uniform sampler2D tex;uniform vec2 view,card;uniform float dpr,d,edge,reach,small,seed,time,push,rad;',
    'void main(){',
    ' float a=min(abs(d),1.),side=d<0.?-1.:1.,s=mix(1.,small,a),w=card.x*s;',
    ' float solid=min(w*.42,reach*.4),from=mix(-card.x*.5,edge,abs(d));',
    ' vec2 f=gl_FragCoord.xy/dpr;',
    // Стекло: у центра карточка ровная, ближе к краю экрана раскрывается раструбом. Раструб привязан к экрану, поэтому при листании карточка въезжает в него плавно. Снаружи по кромке жёлтая, розовая и сиреневая полоски, как в призме.
    ' vec2 p=f-view*.5;p.y=-p.y;float x=p.x*side-from,o=max(0.,p.x*side-edge-solid),n=min(1.15,o/(reach-solid));',
    '  float amp=(.14+.62*clamp((reach-40.)/300.,0.,1.))*(1.+.05*sin(time*.7+seed)),open=1.+amp*pow(n,1.9),half_h=card.y*s*.5;',
    '  float u=(x-o)/w+.42*(1.-exp(-o/(.42*w))),v=p.y/(half_h*2.*open)+.5;',
    '  float spread=n*n*.07+push*.006;vec3 sum=vec3(0.),ws=vec3(0.);float al=0.;',
    '  for(int i=0;i<18;i++){float k=(float(i)+.5)/18.;vec3 wt=mix(vec3(.75),clamp(1.5-abs(4.*k-vec3(1.,2.,3.)),0.,1.),.4);',
    '   float ui=u+(k-.5)*spread;vec2 q=abs(vec2(ui,v)-.5)*card-card*.5+rad;',
    '   float bx=length(max(q,0.))+min(max(q.x,q.y),0.)-rad,ai=clamp(.5-bx*s*open*dpr/(1.+n*2.),0.,1.);',
    '   sum+=wt*ai*texture2D(tex,vec2(d<0.?1.-ui:ui,v)).rgb;ws+=wt;al+=ai/18.;}',
    '  vec3 c=sum/ws;float slope=half_h*amp*1.9*pow(n,.9)/(reach-solid),out_y=(abs(p.y)-half_h*open)/sqrt(1.+slope*slope);',
    '  float wide=74.*amp*pow(n,1.25),t=out_y/max(wide,.01);',
    '  vec3 hue=mix(vec3(1.,.90,.25),vec3(.95,.38,.74),smoothstep(.06,.24,t));hue=mix(hue,vec3(.90,.62,.98),smoothstep(.26,.55,t));',
    '  float fringe=smoothstep(1.5,9.,wide)*smoothstep(-.04,.02,t)*(1.-smoothstep(.12,1.,t))*(1.-.25*smoothstep(.36,.44,t)*(1.-smoothstep(.44,.6,t)));',
    '  c=mix(c,vec3(1.,.90,.30)*al,.75*smoothstep(1.5,9.,wide)*smoothstep(-5.,0.,out_y));',
    '  c+=smoothstep(0.,.5,al)*(1.-smoothstep(.5,1.,al))*a*.12*al;fringe*=(1.-al)*(1.-smoothstep(.97,1.,u))*smoothstep(0.,.03,u);',
    '  float k=1.-smoothstep(1.,1.7,abs(d));gl_FragColor=vec4(min(c+hue*fringe,vec3(1.))*k,(al+fringe)*k);',
    '}'].join('\n');

  // Рисует карточку из страницы на обычный холст: фон, картинку и строки текста на их местах.
  function snapshot(a, scale) {
    var c = document.createElement('canvas'), box = a.getBoundingClientRect(), css = getComputedStyle(a);
    c.width = Math.round(box.width * scale); c.height = Math.round(box.height * scale);
    var x = c.getContext('2d'), img = a.querySelector('img'), b = img.getBoundingClientRect();
    x.scale(scale, scale); x.fillStyle = css.backgroundColor; x.fillRect(0, 0, box.width, box.height);
    var k = Math[getComputedStyle(img).objectFit === 'cover' ? 'max' : 'min'](b.width / img.naturalWidth, b.height / img.naturalHeight), iw = img.naturalWidth * k, ih = img.naturalHeight * k;
    x.drawImage(img, b.left - box.left + (b.width - iw) / 2, b.top - box.top, iw, ih);
    var walk = document.createTreeWalker(a, NodeFilter.SHOW_TEXT), node, range = document.createRange();
    x.textBaseline = 'alphabetic';
    while ((node = walk.nextNode())) {
      var f = getComputedStyle(node.parentElement);
      x.font = f.fontWeight + ' ' + f.fontSize + ' ' + f.fontFamily; x.fillStyle = f.color;
      if ('letterSpacing' in x) x.letterSpacing = f.letterSpacing === 'normal' ? '0px' : f.letterSpacing;
      var m = x.measureText('H'), lines = [];
      for (var i = 0; i < node.length; i++) {
        range.setStart(node, i); range.setEnd(node, i + 1);
        var r = range.getBoundingClientRect(), last = lines[lines.length - 1];
        if (!r.width) continue;
        if (last && Math.abs(last.top - r.top) < 4) last.text += node.data[i];
        else lines.push({ text: node.data[i], left: r.left, top: r.top, h: r.height });
      }
      lines.forEach(function (l) {
        x.fillText(l.text, l.left - box.left, l.top - box.top + (l.h + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2);
      });
    }
    return c;
  }

  function carousel(root) {
    var links = Array.prototype.slice.call(root.querySelectorAll('.carousel-list a'));
    var n = links.length, pos = 0, target = 0, raf = 0, last = 0, pitch = 1, seen = '';
    var view = document.createElement('canvas'), ring = document.createElement('div');
    view.className = 'carousel-view'; ring.className = 'carousel-ring';
    view.setAttribute('aria-hidden', 'true');
    // Копии подписей для глаз; настоящие остаются в списке для скринридера
    var caps = document.createElement('div'), labels = links.map(function (a) { return caps.appendChild(a.parentNode.querySelector('.case-cap').cloneNode(true)); });
    caps.className = 'carousel-caps'; caps.setAttribute('aria-hidden', 'true');
    var g = shader(view, LENS, ['tex', 'view', 'card', 'dpr', 'd', 'edge', 'reach', 'small', 'seed', 'time', 'push', 'rad']);
    if (!g) return null; // без WebGL остаётся обычная лента
    var gl = g.gl, u = g.u, textures = [], out = root.querySelector('output'), size = {};
    var bar = root.querySelector('.carousel-bar'), open = root.querySelector('[data-open]');
    var time = 2, alive = false, prev = 0;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    function mod(a) { return ((a % n) + n) % n; }
    function offset(i) { var d = mod(i - pos); return d >= n / 2 ? d - n : d; }

    function build() {
      var css = getComputedStyle(root), w = parseFloat(css.getPropertyValue('--card-w')), h = parseFloat(css.getPropertyValue('--card-h'));
      var W = root.clientWidth, bleed = W < 700 ? 64 : 140, H = h * 1.08 + bleed * 2, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (!W) return;
      size = { w: w, h: h, W: W, H: H, dpr: dpr, edge: w / 2 + Math.max(16, Math.min(150, (W - w) * 0.14)) };
      size.rad = parseFloat(getComputedStyle(links[0]).borderTopLeftRadius) || 0;
      size.reach = Math.max(40, W / 2 - size.edge);
      size.small = W < 700 ? 0.84 : 0.72;
      pitch = size.edge + w / 2;
      view.width = Math.round(W * dpr); view.height = Math.round(H * dpr); view.style.height = H + 'px'; view.style.marginBlock = -bleed + 'px'; // раструб выше карточки, запас по высоте не сдвигает страницу
      if (seen !== w + '/' + dpr) {
        seen = w + '/' + dpr;
        links.forEach(function (a, i) {
          textures[i] = textures[i] || gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, textures[i]);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, snapshot(a, dpr));
          [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]
            .forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p[0], p[1]); });
        });
      }
      render();
    }

    function render() {
      gl.viewport(0, 0, view.width, view.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(u.view, size.W, size.H); gl.uniform2f(u.card, size.w, size.h);
      gl.uniform1f(u.rad, size.rad); gl.uniform1f(u.dpr, size.dpr); gl.uniform1f(u.edge, size.edge); gl.uniform1f(u.reach, size.reach); gl.uniform1f(u.small, size.small);
      gl.uniform1f(u.time, time); gl.uniform1f(u.push, Math.min(1, Math.abs(target - pos) * 1.6));
      links.map(function (a, i) { return [offset(i), i]; })
        .filter(function (c) { return Math.abs(c[0]) < 1.7; })
        .sort(function (a, b) { return Math.abs(b[0]) - Math.abs(a[0]); })
        .forEach(function (c) {
          gl.bindTexture(gl.TEXTURE_2D, textures[c[1]]);
          gl.uniform1f(u.d, c[0]); gl.uniform1f(u.seed, c[1] * 7.7);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        });
      labels.forEach(function (el, i) {
        var d = offset(i), show = Math.max(0, 1 - Math.abs(d) * 2); // подпись есть только у средней карточки
        el.style.opacity = show; el.style.visibility = show ? 'visible' : 'hidden';
        el.style.transform = 'translateX(calc(-50% + ' + (d * (size.edge + size.w * size.small / 2)).toFixed(1) + 'px))';
      });
      var now = Math.round(pos);
      if (now !== last) { last = now; swipe(); }
      var card = links[mod(now)], soon = !card.hasAttribute('href'), title = card.querySelector('h3').textContent.replace(/\s+/g, ' ');
      var note = mod(now) + 1 + T.of + n + (soon ? T.soon : '');
      if (out.textContent !== note) out.textContent = note;
      open.setAttribute('aria-disabled', soon);
      open.setAttribute('aria-label', (soon ? T.soonTitle : T.open) + title);
    }

    function frame() {
      pos += (target - pos) * 0.12;
      if (Math.abs(target - pos) < 0.002) { pos = target; raf = 0; } else raf = requestAnimationFrame(frame);
      render();
    }
    // Стекло медленно колышется, пока карусель на экране
    function sway(now) {
      if (!alive) return;
      requestAnimationFrame(sway);
      if (now - prev < 30) return;
      time += Math.min(0.1, (now - prev) / 1000); prev = now;
      if (!raf && size.W) render();
    }
    function go(to) {
      target = to;
      if (calm.matches) { cancelAnimationFrame(raf); raf = 0; pos = to; render(); }
      else if (!raf) raf = requestAnimationFrame(frame);
    }
    function toCard(i) { go(Math.round(pos) + shortest(i)); }
    function shortest(i) { var d = mod(i - Math.round(pos)); return d > n / 2 ? d - n : d; }

    open.addEventListener('click', function () { links[mod(Math.round(target))].click(); });
    root.querySelector('[data-prev]').addEventListener('click', function () { go(Math.round(target) - 1); });
    root.querySelector('[data-next]').addEventListener('click', function () { go(Math.round(target) + 1); });
    links.forEach(function (a, i) {
      a.addEventListener('focus', function () { if (textures.length) toCard(i); });
      a.addEventListener('keydown', function (e) {
        var step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (step) { e.preventDefault(); links[mod(i + step)].focus(); }
      });
    });

    var drag = null;
    view.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      cancelAnimationFrame(raf); raf = 0;
      drag = { x: e.clientX, from: pos, v: 0, px: e.clientX, t: e.timeStamp, moved: false };
    });
    window.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < 6) return;
      drag.moved = true;
      var dt = Math.max(1, e.timeStamp - drag.t);
      drag.v = 0.6 * drag.v + 0.4 * (e.clientX - drag.px) / dt;
      drag.px = e.clientX; drag.t = e.timeStamp;
      pos = target = drag.from - dx / pitch;
      render();
    });
    window.addEventListener('pointerup', function (e) {
      if (!drag) return;
      var was = drag; drag = null;
      if (was.moved) { go(Math.round(pos - was.v * 160 / pitch)); return; }
      var r = view.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, i = mod(Math.round(pos));
      if (Math.abs(x) <= size.w / 2) links[i].click();
      else if (Math.abs(x) >= size.edge) go(Math.round(pos) + (x > 0 ? 1 : -1));
      else go(Math.round(pos));
    });
    window.addEventListener('pointercancel', function () { if (drag) { drag = null; go(Math.round(pos)); } });

    // Снимки делаем, когда готовы шрифт и рисунки. Если браузер запретит, остаётся лента.
    Promise.all([document.fonts.load('600 24px Manrope', T.glyphs), document.fonts.load('500 18px Manrope', T.glyphs)]
      .concat(links.map(function (a) { return a.querySelector('img').decode(); }))).then(function () {
      root.insertBefore(caps, bar); root.insertBefore(view, bar); root.appendChild(ring); root.classList.add('is-on');
      build();
      new ResizeObserver(build).observe(root);
      if (!calm.matches) new IntersectionObserver(function (e) {
        var now = e[e.length - 1].isIntersecting;
        if (now && !alive) { alive = true; requestAnimationFrame(sway); } else if (!now) alive = false;
      }).observe(view);
    }).catch(function () { caps.remove(); view.remove(); ring.remove(); root.classList.remove('is-on'); });
    return { go: go, toCard: toCard };
  }

  // Маскот: стеклянная капля, тянется за курсором. Глазки и улыбка появляются при наведении на любую кнопку.
  var DROP = [
    'precision highp float;',
    'uniform float size,t,joy,open,grow,nap,smile;uniform vec2 m;uniform vec3 A,B,C,K;',
    // «Галька» из двух кругов, а её контур медленно и неровно вздувается волнами, поэтому форма кривая и живая
    'float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*h*k/6.;}',
    'float ci(vec2 p,float x,float y,float r){vec2 q=p-vec2(x,y);float k=r*r*.5;return sqrt(dot(q,q)+k)-sqrt(r*r+k);}',
    'float shape(vec2 p){p-=m*(.07+.035*dot(p,m));p/=grow;',
    ' p+=(.024+.018*joy)*vec2(sin(p.y*3.1+t*(.9+2.*joy)),sin(p.x*2.7-t*(.7+2.*joy)));',
    ' float a=atan(p.y,p.x),e=smoothstep(.1,.6,length(p)),d=smin(ci(p,-.20,.08,.62),ci(p,.34,-.18,.46),.7);',
    ' return (d-e*1.2*(.020*sin(a*2.-.4+.6*sin(t*.5))+.042*sin(a*3.+.6+.6*sin(t*.4))+.012*sin(a*5.+t*.6)))*grow;}',
    // Стекло: те же тёплые цвета, но гладкими разводами с белой кромкой и радужным краем
    'vec3 ramp(float v){vec3 c=mix(vec3(.72,.18,.04),C,smoothstep(.02,.20,v));c=mix(c,B,smoothstep(.30,.58,v));c=mix(c,A,smoothstep(.60,.76,v));return mix(c,vec3(1.),smoothstep(.80,.92,v));}',
    'void main(){vec2 p=(gl_FragCoord.xy/size*2.-1.)*1.25;float px=2.5/size,d=shape(p),a=smoothstep(px*.75,-px*.75,d);',
    ' vec3 col;',
    '{vec2 h=vec2(.02,0.),n=vec2(shape(p+h.xy)-shape(p-h.xy),shape(p+h.yx)-shape(p-h.yx))/.04;float e=clamp(1.+d/.6,0.,1.);vec2 b=p*.9-n*e*e*e*.9-m*.25;',
    '  float v=.42+.44*sin(b.x*2.6+b.y*3.9+.9*sin(b.x*2.4-t*.45)+.6*sin(b.y*3.2+t*.3)+.7*sin(t*.35)+.2),w=.025+.06*e*e;',
    '  col=vec3(ramp(v+w).r,ramp(v).g,ramp(v-w).b);col=mix(col,C*.85,.55*smoothstep(-.12,0.,d));col=mix(col,vec3(1.),.75*smoothstep(-.05,-.028,d)*smoothstep(-.004,-.022,d)*smoothstep(-.3,.8,dot(n,vec2(-.5,.85))));}',
    // Лицо сдвигается за взглядом сильнее тела, край слегка пылит
    ' if(joy>.01){vec2 f=p/grow-m*.17-vec2(.03,.10);float w=min(1.,joy*1.6);',
    '  vec2 e=vec2(abs(f.x)-.22,f.y+.07)-m*vec2(.012,.012);',
    // Во сне глаза это тонкие дуги веками вниз, они раскрываются в обычные глаза без скачка
    '  e.y+=nap*(.035-9.*e.x*e.x);e.x/=1.+.4*nap;e.y/=max(.12,open*w);',
    '  float eye=(length(e/vec2(.062,.092))-1.)*.062+(1.-smoothstep(0.,.25,joy))*.1;',
    '  vec2 g=vec2(abs(f.x),-(f.y+.20));float an=1.12*w*smile;vec2 sc=vec2(sin(an),cos(an));',
    '  float mouth=(sc.y*g.x>sc.x*g.y?length(g-sc*.17):abs(length(g)-.17))-.026*w;',
    '  col=mix(col,K,smoothstep(px,-px,min(eye,mouth)));',
    '  col=mix(col,vec3(1.),smoothstep(px,-px,length(vec2(abs(f.x+.02)-.22,f.y+.035))-.02)*step(.7,open*w)*step(nap,.2));}',
    ' gl_FragColor=vec4(col*a,a);}'].join('\n');
  var BUTTONS = '.btn, .skip, .menu a', touch = window.matchMedia('(hover: none)');

  function mascot(el) {
    var g = shader(el, DROP, ['size', 't', 'joy', 'open', 'grow', 'nap', 'smile', 'm', 'A', 'B', 'C', 'K'], { preserveDrawingBuffer: true });
    if (!g) return null;
    // На телефоне наведения нет, поэтому там капля улыбается всегда
    var gl = g.gl, u = g.u, css = getComputedStyle(el), s = { x: 0.3, y: -0.25, joy: +touch.matches, want: +touch.matches, t: 4 }, scene = null, mouse = null, on = false, last = 0;
    ['A', 'B', 'C', 'K'].forEach(function (k, i) {
      var h = css.getPropertyValue(['--dust-light', '--dust-base', '--dust-deep', '--on-light'][i]).trim();
      gl.uniform3f(u[k], parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
    });
    function draw() {
      var dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(el.clientWidth * dpr);
      if (!w) return;
      if (el.width !== w || el.height !== w) el.width = el.height = w;
      gl.viewport(0, 0, w, w); gl.clear(gl.COLOR_BUFFER_BIT);
      var blink = calm.matches ? 1 : Math.min(1, Math.abs((s.t % 3.7) - 3.5) / 0.09); // моргает раз в 3,7 секунды
      var now = scene || { x: s.x, y: s.y, joy: s.joy, open: blink, grow: 1, nap: 0, smile: 1 };
      gl.uniform1f(u.size, w); gl.uniform1f(u.open, now.open); gl.uniform1f(u.nap, now.nap); gl.uniform1f(u.smile, now.smile);
      gl.uniform1f(u.t, s.t); gl.uniform1f(u.joy, now.joy); gl.uniform1f(u.grow, now.grow); gl.uniform2f(u.m, now.x, -now.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function frame(now) {
      if (!on) return;
      var dt = Math.min(0.05, (now - last) / 1000 || 0), k = 1 - Math.exp(-dt * 6), x = Math.sin(s.t * 0.7) * 0.8, y = Math.cos(s.t * 0.55) * 0.6;
      last = now; s.t += dt;
      if (mouse) {
        var b = el.getBoundingClientRect(), dx = mouse[0] - b.left - b.width / 2, dy = mouse[1] - b.top - b.height / 2, l = Math.hypot(dx, dy) || 1, f = Math.min(1, l / 240);
        x = dx / l * f; y = dy / l * f;
      }
      s.x += (x - s.x) * k; s.y += (y - s.y) * k; s.joy += (s.want - s.joy) * (1 - Math.exp(-dt * 9));
      draw(); requestAnimationFrame(frame);
    }
    function joy(v) { s.want = v || touch.matches ? 1 : 0; if (calm.matches) { s.joy = s.want; draw(); } }
    draw();
    if (calm.matches) new ResizeObserver(draw).observe(el);
    else {
      ['pointermove', 'pointerdown'].forEach(function (e) { window.addEventListener(e, function (v) { mouse = [v.clientX, v.clientY]; }); });
      // Рисуем, только пока маскот на экране.
      new IntersectionObserver(function (e) {
        var now = e[e.length - 1].isIntersecting;
        if (now && !on) { on = true; requestAnimationFrame(frame); } else if (!now) on = false;
      }).observe(el);
    }
    document.addEventListener('pointerover', function (e) { joy(!!e.target.closest(BUTTONS)); });
    document.addEventListener('focusin', function (e) { joy(e.target.matches(':focus-visible') && !!e.target.closest(BUTTONS)); });
    document.addEventListener('focusout', function () { joy(false); });
    return { joy: joy, play: function (v) { scene = v; } }; // play: сценка, где лицом и размером управляют снаружи
  }

  // Загрузка: капля растёт во сне, приоткрывает глаза, просыпается, осматривается и улыбается.
  // Показывается один раз, класс is-loading ставит скрипт в <head>. Время в секундах.
  var GROWN = 1.9, AWAKE = 2.6, END = 3.9;
  function ease(from, to, t) { var k = Math.max(0, Math.min(1, (t - from) / (to - from))); return k * k * (3 - 2 * k); }
  function bump(from, to, t) { var mid = (from + to) / 2; return ease(from, mid, t) - ease(mid, to, t); }
  function waking(t) {
    var peek = bump(2.05, 2.5, t), wake = ease(AWAKE, AWAKE + 0.16, t), since = Math.max(0, t - AWAKE);
    return {
      grow: 0.14 + 0.86 * ease(0, GROWN, t), joy: 1,
      nap: 1 - Math.max(0.9 * peek, wake),
      open: Math.max(0.18 + 0.2 * peek, wake * (1 + 0.3 * Math.exp(-4 * since))) * (1 - 0.9 * bump(3.3, 3.5, t)),
      smile: 0.2 + 0.8 * ease(AWAKE + 0.15, AWAKE + 0.5, t),
      x: 0.8 * (bump(2.95, 3.75, t) - bump(2.65, 3.15, t)), y: 0.55 - 0.65 * wake,
      // дышит во сне, приседает перед пробуждением и пружинит после
      stretch: 0.03 * Math.sin(t * 4.2) * (1 - wake) - 0.07 * bump(2.4, 2.75, t) + 0.12 * Math.exp(-5 * since) * Math.sin(13 * since)
    };
  }
  function loader(el, m) {
    var page = document.querySelectorAll('body > :not(.loader):not(script)'), drop = el.querySelector('.mascot'), t0 = 0, done = false, called = false;
    function finish() {
      if (done) return;
      done = true;
      page.forEach(function (n) { n.inert = false; });
      el.classList.add('is-done');
      setTimeout(function () { document.documentElement.classList.remove('is-loading'); el.remove(); }, 300);
    }
    page.forEach(function (n) { n.inert = true; });
    // Звук один раз: когда маскот просыпается. Если браузер не даёт звучать без действия, то при первом касании или клавише.
    var rang = false;
    function ring() {
      if (rang || muted) return;
      rang = true;
      playClick().catch(function () { rang = false; });
    }
    ['pointerdown', 'click', 'keydown'].forEach(function (e) { document.addEventListener(e, function touch() { if (el.isConnected) ring(); else document.removeEventListener(e, touch); }); });
    el.querySelector('.skip').addEventListener('click', finish);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') finish(); });
    setTimeout(finish, END * 1000 + 600); // запас на случай, если вкладка в фоне и кадры не идут
    if (!m) { setTimeout(finish, GROWN * 1000); return; } // без WebGL показать нечего, остаётся полоса
    m.play(waking(0));
    requestAnimationFrame(function step(now) {
      t0 = t0 || now;
      var t = (now - t0) / 1000, pose = waking(t);
      m.play(pose);
      if (t >= AWAKE && !called) { called = true; ring(); }
      drop.style.transform = 'scale(' + (1 - pose.stretch * 0.7).toFixed(4) + ',' + (1 + pose.stretch).toFixed(4) + ')';
      if (t < END && !done) requestAnimationFrame(step); else finish();
    });
  }

  // Смена языка не сбивает раздел, который открыт по ссылке
  document.querySelectorAll('.lang a').forEach(function (a) { a.addEventListener('click', function () { a.hash = location.hash; }); });
  try { var saved = sessionStorage.getItem('sound'); if (saved) setSound(saved === 'on'); } catch (e) {}
  document.querySelectorAll('[data-sound]').forEach(sound);
  document.querySelectorAll('[data-menu]').forEach(menu);
  document.querySelectorAll('.marquee').forEach(marquee);
  document.querySelectorAll('.carousel').forEach(carousel);
  document.querySelectorAll('.mascot').forEach(function (el) {
    var load = el.closest('.loader');
    if (!load) mascot(el);
    else if (document.documentElement.classList.contains('is-loading')) loader(load, mascot(el));
  });
})();
