(() => {
  const app = document.getElementById('app');
  const nav = document.getElementById('nav');
  const KEY = 'tagesfilm.v1';
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const fakeDate = local && new URLSearchParams(location.search).get('heute');

  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = () => fakeDate || iso(new Date());
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const shift = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const nice = s => parse(s).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });

  const fresh = () => ({ done: [], step: {}, pack: {}, next: 0, saved: [], review: [], answers: {}, newsFrom: {} });
  let state;
  try { state = { ...fresh(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { state = fresh(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };

  // Texte immer als Text einsetzen, nie als HTML
  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v);
    }
    n.append(...kids.flat().filter(x => x != null && x !== false));
    return n;
  }

  let day = null, view = 'home', loadedFor = null;
  const words = v => typeof v === 'string' ? v.split(/\s+/).length
    : v && typeof v === 'object' ? Object.entries(v).reduce((a, [k, x]) => a + (k === 'url' ? 0 : words(x)), 0) : 0;
  const minutes = st => st.type === 'quiz' ? Math.round(st.questions.length * 0.4) || 1
    : Math.max(1, Math.round(words(st.items || st.card || st.recipe) / 160));

  async function getJSON(path) {
    const r = await fetch(path, { cache: 'no-cache' });
    if (!r.ok) throw new Error(path + ' ' + r.status);
    return r.json();
  }

  async function load() {
    const date = today();
    const [index, stock] = await Promise.all([getJSON('./content/index.json'), getJSON('./content/vorrat.json')]);
    const past = index.days.filter(d => d <= date).sort();
    const latest = past[past.length - 1];
    let pack, news = null, newsDate = null;
    if (latest === date && state.pack[date] == null) {
      pack = await getJSON(`./content/${date}.json`);
      news = pack.news; newsDate = date;
    } else {
      if (state.pack[date] == null) { state.pack[date] = state.next % stock.packs.length; state.next++; save(); }
      pack = stock.packs[state.pack[date]];
      // Nachrichten höchstens zwei Tage alt zeigen, immer mit Datum
      const from = state.newsFrom[date] !== undefined ? state.newsFrom[date] : (latest && latest >= shift(date, -2) ? latest : null);
      if (from) { news = (await getJSON(`./content/${from}.json`)).news; newsDate = from; }
    }
    const stations = [];
    if (news?.length) stations.push({ type: 'news', name: 'Was geht ab', items: news, date: newsDate });
    for (const c of pack.cards) stations.push({ type: 'card', name: c.topic, card: c });
    stations.push({ type: 'recipe', name: 'Küche', recipe: pack.recipe });
    const own = pack.quiz.map(q => q.q);
    // Wiederholung: bis zu zwei früher falsch beantwortete Fragen
    if (!state.answers[date]) state.answers[date] = { picked: {}, extra: state.review.filter(q => !own.includes(q.q)).slice(0, 2) };
    stations.push({ type: 'quiz', name: 'Quiz', questions: [...pack.quiz, ...state.answers[date].extra] });
    for (const st of stations) st.min = minutes(st);
    day = { date, stations, newsDate, newsMissing: !news?.length, lastNews: latest };
    loadedFor = date;
  }

  function streak() {
    const done = new Set(state.done);
    let d = done.has(today()) ? today() : shift(today(), -1), n = 0;
    while (done.has(d)) { n++; d = shift(d, -1); }
    return n;
  }

  const step = () => Math.min(state.step[day.date] || 0, day.stations.length);

  function film(current, now) {
    return el('div', { class: 'film', role: 'img', 'aria-label': `${current} von ${day.stations.length} Stationen geschafft` },
      day.stations.map((_, i) => el('i', { class: i < current ? 'done' : (now && i === current ? 'now' : '') })));
  }

  function saveButton(id, title, text) {
    const has = () => state.saved.some(s => s.id === id);
    const b = el('button', { class: 'save', 'aria-pressed': String(has()), onclick: () => {
      state.saved = has() ? state.saved.filter(s => s.id !== id) : [{ id, title, text, date: day.date }, ...state.saved];
      save(); b.setAttribute('aria-pressed', String(has())); b.textContent = has() ? 'Gemerkt' : 'Merken';
    } }, has() ? 'Gemerkt' : 'Merken');
    return b;
  }

  function go(n) { state.newsFrom[day.date] = day.newsDate; state.step[day.date] = n; save(); render(); scrollTo(0, 0); }

  function home() {
    const s = step(), total = day.stations.length, n = streak();
    const done = state.done.includes(day.date);
    const minutes = day.stations.reduce((a, x) => a + x.min, 0);
    return [
      el('p', { class: 'soft' }, nice(day.date)),
      el('h1', {}, done ? 'Film ist voll.' : `${minutes} Minuten, dann ist Schluss.`),
      film(done ? total : s, !done),
      el('p', {}, n ? `${n} ${n === 1 ? 'Tag' : 'Tage'} in Folge.` : 'Heute startet deine Serie.'),
      day.newsDate !== day.date && el('p', { class: 'soft' }, day.newsDate
        ? `Die Nachrichten sind vom ${nice(day.newsDate)}. Neue kommen erst mit der automatischen Aktualisierung.`
        : 'Heute gibt es keine frischen Nachrichten. Die automatische Aktualisierung ist noch nicht eingerichtet.'),
      el('ul', { class: 'stations' }, day.stations.map(x => el('li', {}, el('span', {}, x.name), el('span', {}, `${x.min} Min`)))),
      el('button', { class: 'primary', onclick: () => { view = 'play'; if (done) state.step[day.date] = 0; render(); scrollTo(0, 0); } },
        done ? 'Nochmal ansehen' : s ? 'Weitermachen' : 'Los geht’s'),
    ];
  }

  function body(st) {
    if (st.type === 'news') return [
      el('h2', {}, 'Was geht ab'),
      el('p', { class: 'soft' }, `Stand ${nice(st.date)}`),
      st.items.map((x, i) => el('article', { class: 'sheet' }, el('h3', {}, x.title), el('p', {}, x.text),
        el('p', { class: 'soft' }, 'Quelle: ', el('a', { href: /^https:\/\//.test(x.url) ? x.url : '#', target: '_blank', rel: 'noopener' }, x.source)),
        saveButton(`${st.date}-n${i}`, x.title, x.text))),
    ];
    if (st.type === 'card') {
      const c = st.card;
      return [el('p', { class: 'soft' }, c.topic), el('h2', {}, c.title),
        el('div', { class: 'sheet' }, c.text.map(t => el('p', {}, t)), el('p', { class: 'merk' }, c.merk),
          c.beispiel && [el('h3', {}, 'Beispiel'), el('p', {}, c.beispiel)],
          c.fehler && [el('h3', {}, 'Typischer Fehler'), el('p', {}, c.fehler)],
          c.tun && [el('h3', {}, 'Probier es aus'), el('p', {}, c.tun)], saveButton(c.title, c.title, c.merk))];
    }
    if (st.type === 'recipe') {
      const r = st.recipe;
      return [el('p', { class: 'soft' }, `Küche, ${r.time}, ${r.servings}`), el('h2', {}, r.title),
        el('div', { class: 'sheet' }, el('h3', {}, 'Zutaten'), el('ul', {}, r.ingredients.map(t => el('li', {}, t))),
          el('h3', {}, 'So geht’s'), el('ol', {}, r.steps.map(t => el('li', {}, t))), el('p', { class: 'merk' }, r.tip),
          saveButton(r.title, r.title, `${r.ingredients.join(', ')}. ${r.steps.join(' ')}`))];
    }
    return quiz(st);
  }

  function quiz(st) {
    const picked = state.answers[day.date].picked;
    return [el('h2', {}, 'Was ist hängen geblieben?'), st.questions.map((q, i) => {
      const chosen = picked[i];
      return el('div', { class: 'sheet' }, el('h3', {}, q.q),
        q.a.map((a, j) => el('button', {
          class: 'answer' + (chosen == null ? '' : j === q.c ? ' right' : j === chosen ? ' wrong' : ''),
          disabled: chosen != null,
          onclick: () => {
            picked[i] = j;
            state.review = state.review.filter(r => r.q !== q.q);
            if (j !== q.c) state.review.push(q);
            const y = scrollY; save(); render(); scrollTo(0, y);
          } }, a + (chosen == null ? '' : j === q.c ? ' ✓' : j === chosen ? ' ✗' : ''))),
        chosen != null && el('p', { class: 'soft', style: 'margin-top:12px' }, q.why));
    })];
  }

  function play() {
    const total = day.stations.length, s = step();
    if (s >= total) return end();
    const st = day.stations[s], last = s === total - 1;
    const open = st.type === 'quiz' && Object.keys(state.answers[day.date].picked).length < st.questions.length;
    return [
      el('div', { class: 'top' },
        el('button', { class: 'quiet', onclick: () => s ? go(s - 1) : (view = 'home', render()) }, 'Zurück'),
        el('span', { class: 'soft' }, `Bild ${s + 1} von ${total}`)),
      film(s, true), body(st),
      el('button', { class: 'primary', disabled: open, style: open ? 'opacity:.4' : false, onclick: () => {
        if (last && !state.done.includes(day.date)) state.done.push(day.date);
        go(s + 1);
      } }, last ? (open ? 'Erst alle Fragen beantworten' : 'Film abschließen') : 'Weiter'),
    ];
  }

  function end() {
    const n = streak();
    return [el('div', { class: 'end' },
      el('h1', {}, 'Fertig für heute.'), film(day.stations.length),
      el('p', {}, `${n} ${n === 1 ? 'Tag' : 'Tage'} in Folge. Morgen gibt es einen neuen Film.`),
      el('p', { class: 'soft' }, 'Mehr kommt heute nicht. Leg das Handy ruhig weg.'),
      el('button', { class: 'quiet', onclick: () => { view = 'home'; render(); } }, 'Zur Übersicht'))];
  }

  function saved() {
    return [el('h1', {}, 'Gemerkt'),
      !state.saved.length && el('p', { style: 'margin-top:14px' }, 'Noch nichts gespeichert. Tippe bei einer Karte oder einem Rezept auf „Merken“.'),
      el('div', { style: 'margin-top:18px' }, state.saved.map(x => el('article', { class: 'sheet' }, el('h3', {}, x.title), el('p', {}, x.text),
        el('button', { class: 'quiet', onclick: () => { state.saved = state.saved.filter(s => s.id !== x.id); save(); render(); } }, 'Entfernen'))))];
  }

  function render() {
    const nodes = view === 'saved' ? saved() : view === 'play' ? play() : home();
    app.replaceChildren(...nodes.flat(2).filter(Boolean));
    nav.hidden = view === 'play';
    nav.style.display = nav.hidden ? 'none' : '';
    for (const b of nav.children) b.setAttribute('aria-current', b.dataset.view === view ? 'page' : 'false');
  }

  async function start() {
    try { await load(); render(); }
    catch (e) {
      console.warn(e);
      app.replaceChildren(el('h2', {}, 'Inhalte konnten nicht geladen werden.'),
        el('p', {}, 'Prüfe deine Internetverbindung.'),
        el('button', { class: 'primary', onclick: start }, 'Erneut versuchen'));
    }
  }

  nav.addEventListener('click', e => { const v = e.target.dataset.view; if (v && day) { view = v; render(); scrollTo(0, 0); } });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && loadedFor && loadedFor !== today()) { view = 'home'; start(); }
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  start();
})();
