
(function(){
  // ---------- hero rotating loop ----------
  var hero = document.getElementById('heroVideo');
  var heroTitle = document.getElementById('heroTitle');
  var heroIdx = document.getElementById('heroIdx');
  var heroList = JSON.parse(document.getElementById('loopData').textContent);
  var hi = 0, heroTimer = null;
  function setHero(i){
    if(!hero) return;
    hi = i % heroList.length;
    var l = heroList[hi];
    hero.poster = l.poster; hero.src = l.preview; hero.load();
    var p = hero.play(); if(p && p.catch) p.catch(function(){});
    heroTitle.textContent = l.id + ' · ' + l.title;
    heroIdx.textContent = (hi+1) + ' / ' + heroList.length;
  }
  if(hero){
    setHero(0);
    heroTimer = setInterval(function(){ setHero(hi+1); }, 10500);
    hero.addEventListener('click', function(){ setHero(hi+1); resetTimer(); });
  }
  function resetTimer(){ if(heroTimer){ clearInterval(heroTimer); heroTimer = setInterval(function(){ setHero(hi+1); }, 10500); } }

  // ---------- in-viewport autoplay for gallery videos ----------
  var vids = [].slice.call(document.querySelectorAll('video.autoplay'));
  if('IntersectionObserver' in window){
    var io = new IntersectionObserver(function(entries){
      entries.forEach(function(e){
        var v = e.target;
        if(e.isIntersecting){ var p = v.play(); if(p&&p.catch) p.catch(function(){}); }
        else { v.pause(); }
      });
    }, {rootMargin:'120px 0px', threshold:0.08});
    vids.forEach(function(v){ io.observe(v); });
  } else {
    vids.forEach(function(v){ v.play && v.play().catch(function(){}); });
  }

  // ---------- filter chips ----------
  var chips = [].slice.call(document.querySelectorAll('.chip'));
  var cards = [].slice.call(document.querySelectorAll('#loopGrid .card'));
  chips.forEach(function(c){
    c.addEventListener('click', function(){
      chips.forEach(function(x){ x.setAttribute('aria-pressed', x===c ? 'true' : 'false'); });
      var f = c.getAttribute('data-filter');
      cards.forEach(function(card){
        var match = (f === 'all' || card.getAttribute('data-family') === f);
        card.classList.toggle('hide', !match);
      });
    });
  });

  // ---------- transition stage switch ----------
  [].slice.call(document.querySelectorAll('.toggle button')).forEach(function(b){
    b.addEventListener('click', function(){
      document.querySelectorAll('.toggle button').forEach(function(x){ x.classList.toggle('on', x===b); });
      document.body.classList.remove('stage-gradient','stage-black');
      var s = b.getAttribute('data-stage');
      if(s === 'gradient') document.body.classList.add('stage-gradient');
      if(s === 'black') document.body.classList.add('stage-black');
    });
  });

  // ---------- modal ----------
  var modal = document.getElementById('modal');
  var mv = document.getElementById('modalVideo');
  var mt = document.getElementById('modalTitle');
  var md = document.getElementById('modalDesc');
  function openModal(l){
    mt.textContent = l.id + ' · ' + l.title + ' — ' + l.family;
    md.textContent = l.desc + '  (1920×1080 · 30 fps · 10 s · H.264 MP4 · seamless loop)';
    mv.src = l.preview; mv.loop = true; mv.play().catch(function(){});
    modal.classList.add('open');
  }
  function closeModal(){ modal.classList.remove('open'); mv.pause(); mv.removeAttribute('src'); }
  [].slice.call(document.querySelectorAll('#loopGrid .thumb')).forEach(function(t, i){
    t.addEventListener('click', function(){ openModal(heroList[i]); });
  });
  document.getElementById('modalClose').addEventListener('click', closeModal);
  modal.addEventListener('click', function(e){ if(e.target === modal) closeModal(); });
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape') closeModal(); });

  // ---------- copy ffmpeg ----------
  var cp = document.getElementById('copyCmd');
  if(cp){ cp.addEventListener('click', function(){
    var txt = document.getElementById('ffmpegCmd').textContent;
    if(navigator.clipboard){ navigator.clipboard.writeText(txt).then(function(){ cp.textContent='Copied'; setTimeout(function(){cp.textContent='Copy';},1400); }); }
  }); }
})();
