/* Miren Clean Cyber-Minimal OBS Pack — interactive playground */
(function(){
  const WIDGETS = [
    { id:'01', file:'01_starting_soon.html', tab:'01 Starting Soon', name:'Starting Soon',
      desc:'Particle field, countdown, lineup panel.',
      fields:[
        {k:'minutes', label:'Countdown (minutes)', type:'number', def:10, step:0.5, min:0.1},
        {k:'title', label:'Title', type:'text', def:'Starting Soon'},
        {k:'subtitle', label:'Subtitle', type:'text', def:'Grab a drink, get comfortable — we go live shortly.'},
        {k:'schedule', label:'Schedule (time|label;…)', type:'text', def:'20:00|Just Chatting;20:30|Retro Dev Session;21:30|Q&A + Chat'}
      ],
      actions:[['−10s','skip',-10],['+1m','add',60],['Reset','reset']] },
    { id:'02', file:'02_brb_timer.html', tab:'02 BRB Timer', name:'BRB Ring Timer',
      desc:'Circular ring countdown with ETA and hold-music equalizer.',
      fields:[
        {k:'minutes', label:'Break (minutes)', type:'number', def:5, step:0.5, min:0.1},
        {k:'title', label:'Title', type:'text', def:'Be Right Back'},
        {k:'message', label:'Message', type:'text', def:'Grabbing a coffee. The stream resumes automatically.'}
      ],
      actions:[['−10s','skip',-10],['+1m','add',60],['Reset','reset']] },
    { id:'03', file:'03_ending_screen.html', tab:'03 Ending', name:'Ending Screen',
      desc:'Thanks-for-watching screen with next stream card.',
      fields:[
        {k:'minutes', label:'Ending countdown (minutes)', type:'number', def:5, step:0.5, min:0.1},
        {k:'title', label:'Title', type:'text', def:'Thanks for Watching'},
        {k:'next', label:'Next stream', type:'text', def:'FRI · 20:00 KST'},
        {k:'nextTitle', label:'Next stream title', type:'text', def:'Cozy Dev Night · Building an OBS HUD'}
      ],
      actions:[['−10s','skip',-10],['+1m','add',60],['Reset','reset']] },
    { id:'04', file:'04_chat_and_alerts.html', tab:'04 Chat + Alerts', name:'Chat Frame + Alerts',
      desc:'Chat frame and follower / member / tip alert banner.',
      fields:[
        {k:'viewers', label:'Viewers', type:'text', def:'1,284'},
        {k:'pos', label:'Chat side', type:'select', def:'right', options:['right','left']},
        {k:'title', label:'Chat title', type:'text', def:'LIVE CHAT'}
      ],
      actions:[['New Follower','alert',['follow']],['New Member','alert',['sub']],['New Tip','alert',['donation']],['Chat msg','trigger',['chat']]] },
    { id:'05', file:'05_pomodoro_goal.html', tab:'05 Pomodoro + Goal', name:'Pomodoro + Goal Gauge',
      desc:'Focus timer with session dots and a live stream-goal bar.',
      fields:[
        {k:'focus', label:'Focus (minutes)', type:'number', def:25, step:1, min:0.1},
        {k:'short', label:'Short break', type:'number', def:5, step:1, min:0.1},
        {k:'goal_label', label:'Goal label', type:'text', def:'Follower Goal'},
        {k:'goal_current', label:'Goal current', type:'number', def:842, step:1, min:0},
        {k:'goal_target', label:'Goal target', type:'number', def:1000, step:1, min:1}
      ],
      actions:[['Start / Pause','toggle'],['Skip →','skip'],['Reset','reset']] },
    { id:'06', file:'06_now_playing_bar.html', tab:'06 Now Playing', name:'Now Playing / Status Bar',
      desc:'Visualizer bar with track info, progress and clock.',
      fields:[
        {k:'track', label:'Track', type:'text', def:'Midnight Circuit'},
        {k:'artist', label:'Artist', type:'text', def:'Miren Sound Team'},
        {k:'status', label:'Status', type:'text', def:'ON AIR'},
        {k:'pos', label:'Bar position', type:'select', def:'bottom', options:['bottom','top']},
        {k:'duration', label:'Duration (s)', type:'number', def:228, step:1, min:10},
        {k:'progress', label:'Progress (s)', type:'number', def:84, step:1, min:0}
      ],
      actions:[['Pause / Play','toggle'],['Next track','next'],['+30s','jump',30]] }
  ];
  const state = {};
  WIDGETS.forEach(w => { state[w.id] = { theme:'midnight', accentOn:false, accent:'#35e0ff', bd:'studio', values:Object.fromEntries(w.fields.map(f => [f.k, f.def])) }; });
  let current = WIDGETS[0];

  const fieldsEl = document.getElementById('fields'), tabsEl = document.getElementById('tabs'), iframe = document.getElementById('stageFrame'),
        bdRow = document.getElementById('backdropRow'), copyInput = document.getElementById('obsUrl'), extraEl = document.getElementById('extraActions'),
        themeSel = document.getElementById('themeSel'), accentChk = document.getElementById('accentChk'), accentPick = document.getElementById('accentPick'),
        preview = document.getElementById('preview'), toast = document.getElementById('toast'), widgetDesc = document.getElementById('widgetDesc');

  function esc(s){ return String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

  function buildQuery(){
    const st = state[current.id];
    const q = new URLSearchParams();
    q.set('theme', st.theme);
    if (st.accentOn) q.set('accent', st.accent);
    for (const f of current.fields){
      let v = st.values[f.k];
      if (f.type === 'number'){ if (v === '' || isNaN(parseFloat(v))) continue; q.set(f.k, parseFloat(v)); }
      else if (v !== '' && v !== undefined) q.set(f.k, v);
    }
    if (current.id === '04') q.set('demo', '1');
    return q.toString();
  }
  function loadWidget(){
    const qs = buildQuery();
    iframe.src = 'widgets/' + current.file + '?' + qs;
    copyInput.value = new URL('widgets/' + current.file + '?' + qs, location.href).href;
  }
  function renderFields(){
    const st = state[current.id];
    tabsEl.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.id === current.id));
    widgetDesc.textContent = current.desc;
    themeSel.value = st.theme;
    accentChk.textContent = st.accentOn ? 'On — custom accent' : 'Off — use theme';
    accentChk.classList.toggle('on', st.accentOn);
    accentPick.value = st.accent;
    bdRow.querySelectorAll('.bd').forEach(b => b.classList.toggle('on', b.dataset.bd === st.bd));
    preview.className = 'preview ' + st.bd;
    fieldsEl.innerHTML = '';
    current.fields.forEach(f => {
      const div = document.createElement('div'); div.className = 'field';
      let ctl;
      if (f.type === 'select'){
        ctl = `<select data-k="${f.k}">${f.options.map(o => `<option${o === st.values[f.k] ? ' selected' : ''}>${o}</option>`).join('')}</select>`;
      } else {
        ctl = `<input type="${f.type}" data-k="${f.k}" value="${esc(st.values[f.k])}" ${f.type === 'number' ? `step="${f.step || 1}"` : ''}>`;
      }
      div.innerHTML = `<label>${esc(f.label)}</label>${ctl}`;
      fieldsEl.appendChild(div);
    });
    fieldsEl.querySelectorAll('[data-k]').forEach(el => {
      el.addEventListener('input', () => {
        const stt = state[current.id];
        stt.values[el.dataset.k] = el.value;
        if (current.id === '06' && (el.dataset.k === 'track' || el.dataset.k === 'artist' || el.dataset.k === 'duration')) return; // applied on reload
        loadWidget();
      });
      el.addEventListener('change', () => { state[current.id].values[el.dataset.k] = el.value; });
    });
    extraEl.innerHTML = '';
    current.actions.forEach(([label, fn, arg]) => {
      const b = document.createElement('button'); b.textContent = label;
      b.addEventListener('click', () => {
        try {
          const w = iframe.contentWindow.MirenWidget; if (!w) return;
          if (fn === 'alert') w.alert(arg[0]);
          else if (fn === 'trigger') w.trigger(arg[0]);
          else if (fn === 'jump') w.jump(arg);
          else if (fn === 'add') w.add(arg);
          else if (fn === 'skip' && current.id === '01') w.skip(arg);
          else if (typeof w[fn] === 'function') w[fn]();
        } catch (e) {}
      });
      extraEl.appendChild(b);
    });
    extraEl.classList.add('show');
    loadWidget();
  }

  // tabs
  WIDGETS.forEach(w => {
    const b = document.createElement('button'); b.className = 'tab'; b.dataset.id = w.id; b.textContent = w.tab;
    b.addEventListener('click', () => { current = w; renderFields(); });
    tabsEl.appendChild(b);
  });
  themeSel.addEventListener('change', () => { state[current.id].theme = themeSel.value; loadWidget(); });
  accentChk.addEventListener('click', () => {
    const st = state[current.id]; st.accentOn = !st.accentOn;
    accentChk.textContent = st.accentOn ? 'On — custom accent' : 'Off — use theme';
    accentChk.classList.toggle('on', st.accentOn);
    loadWidget();
  });
  accentPick.addEventListener('input', () => { state[current.id].accent = accentPick.value; if (state[current.id].accentOn) loadWidget(); });
  bdRow.querySelectorAll('.bd').forEach(b => b.addEventListener('click', () => {
    state[current.id].bd = b.dataset.bd;
    bdRow.querySelectorAll('.bd').forEach(x => x.classList.toggle('on', x === b));
    preview.className = 'preview ' + b.dataset.bd;
  }));
  document.getElementById('copyBtn').addEventListener('click', () => {
    const done = () => { toast.classList.add('show'); setTimeout(() => toast.classList.remove('show'), 1400); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(copyInput.value).then(done, () => { copyInput.select(); document.execCommand('copy'); done(); });
    else { copyInput.select(); document.execCommand('copy'); done(); }
  });

  // overlay gallery
  const OV = [
    ['webcam_01_hud_corners','HUD Corners','webcam'], ['webcam_02_minimal_line','Minimal Line','webcam'],
    ['webcam_03_cyber_chamfer','Cyber Chamfer','webcam'], ['webcam_04_neon_pill','Neon Pill','webcam'],
    ['chatbox_01_glass','Glass Panel','chatbox'], ['chatbox_02_terminal','Terminal','chatbox'],
    ['chatbox_03_hairline','Hairline','chatbox'], ['chatbox_04_notched','Notched Tab','chatbox'],
    ['ticker_01_pill','Live Pill','ticker'], ['ticker_02_hud_angles','HUD Angles','ticker'],
    ['ticker_03_double_line','Double Hairline','ticker'], ['ticker_04_blocks','Segmented Blocks','ticker']
  ];
  const ogrid = document.getElementById('ogrid');
  ogrid.innerHTML = OV.map(([f, l]) => `<div class="ocard" data-theme="midnight"><img loading="lazy" src="overlays/midnight/${f}.png" alt="${l}"><span>${f}.png</span></div>`).join('');
  document.querySelectorAll('.otab').forEach(t => t.addEventListener('click', () => {
    const th = t.dataset.theme;
    document.querySelectorAll('.otab').forEach(x => x.classList.toggle('on', x === t));
    ogrid.querySelectorAll('.ocard').forEach((c, i) => {
      c.className = 'ocard ' + (th === 'midnight' ? '' : th);
      c.querySelector('img').src = `overlays/${th}/${OV[i][0]}.png`;
    });
  }));

  renderFields();
})();
