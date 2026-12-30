// Attach the trailer and its timed text only after an explicit play or chapter selection.
(() => {
  const video = document.getElementById('featureVideo');
  const start = document.getElementById('featureStart');
  const error = document.getElementById('featureError');
  const chapters = [...document.querySelectorAll('.feature-chapters button')];
  const tracks = [...video.querySelectorAll('track')];
  // Both page languages use the English master. Leave subtitle selection to the viewer.
  // Reserve a separate line below the image. Native controls otherwise lift cues over chart rows.
  const caption = document.getElementById('featureCaption');
  const inlineText = () => {
    const track = tracks.find(el => el.track.mode === 'showing')?.track;
    const external = !!document.fullscreenElement || !!video.webkitDisplayingFullscreen ||
      document.pictureInPictureElement === video;
    video.classList.toggle('inline-cc', !!track && !external);
    caption.textContent = external ? '' : track?.activeCues?.[0]?.text || '';
    caption.lang = track?.language || video.lang;
  };
  for (const el of tracks) el.track.addEventListener('cuechange', inlineText);
  video.textTracks.addEventListener('change', inlineText);
  for (const name of ['webkitbeginfullscreen','webkitendfullscreen','enterpictureinpicture','leavepictureinpicture','seeked']) {
    video.addEventListener(name, inlineText);
  }
  document.addEventListener('fullscreenchange', inlineText);
  const progress = () => {
    const now = video.currentTime;
    const active = chapters.filter(b => Number(b.dataset.start) <= now).pop();
    for (const b of chapters) {
      if (active === b) b.setAttribute('aria-current', 'time');
      else b.removeAttribute('aria-current');
    }
  };
  // Some embedded browsers reach HAVE_ENOUGH_DATA with no running audio clock.
  // Try silent playback once, only after a continuous stall on a buffered frame.
  const audioNote = document.getElementById('featureAudio');
  let startupTimer, recovered = false;
  const cancelWatch = () => clearTimeout(startupTimer);
  const buffered = () => !video.paused && !video.muted && !video.seeking &&
    !video.ended && !video.error && video.readyState >= 3 && !document.hidden;
  function checkStartup() {
    cancelWatch();
    if (recovered || !buffered()) return;
    const at = video.currentTime;
    startupTimer = setTimeout(() => {
      if (!buffered() || video.currentTime !== at) return;
      recovered = true;
      video.muted = true;
      audioNote.hidden = false;
      if (tracks[0]?.hasAttribute('src') && !tracks.some(t => t.track.mode === 'showing')) {
        tracks[0].track.mode = 'showing';
      }
    }, 2500);
  }
  for (const name of ['playing','canplay','seeked']) video.addEventListener(name, checkStartup);
  for (const name of ['pause','waiting','seeking','error','ended']) video.addEventListener(name, cancelWatch);
  video.addEventListener('volumechange', () => {
    if (!video.muted) audioNote.hidden = true;
  });
  const play = time => {
    error.hidden = true;
    if (!video.hasAttribute('src') || video.error) {
      video.src = video.dataset.film;
      if (location.protocol !== 'file:') {
        for (const el of tracks) el.src = el.dataset.trackSrc;
      }
    }
    start.hidden = true;
    video.controls = true;
    video.currentTime = time;
    video.play().catch(e => {
      if (e.name !== 'AbortError' && video.error) error.hidden = false;
    });
    progress();
  };
  start.onclick = () => play(0);
  for (const button of chapters) button.onclick = () => {
    const {top, bottom} = video.getBoundingClientRect();
    if (top < 64 || bottom > innerHeight - 48) {
      document.getElementById('film').scrollIntoView({behavior:'instant',block:'start'});
    }
    play(Number(button.dataset.start));
  };
  const jump = e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    document.getElementById('film').scrollIntoView({behavior:'instant',block:'start'});
    play(!e.currentTarget.classList.contains('replay-edit') ? (video.ended ? 0 : video.currentTime) : Number(chapters.at(-1).dataset.start));
    video.focus({preventScroll:true});
  };
  document.querySelectorAll('#watchFilm, #atlasFilm, .replay-edit').forEach(link => link.addEventListener('click', jump));
  video.addEventListener('timeupdate', progress);
  video.addEventListener('error', () => { error.hidden = false; });
  // Two rapid jumps can happen between successive intersection observations.
  const pauseOutside = () => {
    if (video.paused || document.pictureInPictureElement === video || document.fullscreenElement) return;
    const {top, bottom} = video.getBoundingClientRect();
    if (document.hidden || bottom <= 0 || top >= innerHeight) video.pause();
  };
  video.addEventListener('playing', pauseOutside);
  document.addEventListener('visibilitychange', pauseOutside);
  document.addEventListener('scroll', pauseOutside, {passive:true});
  new IntersectionObserver(pauseOutside).observe(video);
})();
