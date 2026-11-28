// "Listening to" player: the play button and the record both toggle the track, which streams from a
// hidden YouTube player. The record spins while playing and freezes at its current angle when paused
// (CSS animation-play-state). The YouTube API loads the first time the visitor approaches the player,
// so the page itself stays light.
(() => {
  const item = document.querySelector('[data-player]');
  if (!item) return;

  const videoId = item.dataset.video;
  const track = item.dataset.track;
  const mount = item.querySelector('.now__yt > div');
  const toggles = item.querySelectorAll('.now__disc, .now__play');
  const time = item.querySelector('.now__time');
  const idleText = time.textContent;

  let player = null;      // YT.Player once ready
  let loading = false;    // API/player requested
  let wantPlay = false;   // a click arrived before the player was ready
  let playing = false;
  let started = false;
  let ticker = 0;

  const fmt = s => {
    s = Math.floor(s || 0);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  const render = () => {
    item.classList.toggle('is-playing', playing);
    toggles.forEach(btn => {
      btn.setAttribute('aria-pressed', String(playing));
      btn.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} “${track}”`);
    });
    time.textContent = started && player
      ? `${fmt(player.getCurrentTime())} / ${fmt(player.getDuration())}`
      : idleText;
  };

  const onState = ({ data }) => {
    const S = YT.PlayerState;
    playing = data === S.PLAYING || data === S.BUFFERING;
    if (data === S.PLAYING) started = true;
    if (data === S.ENDED) { started = false; player.seekTo(0, true); player.pauseVideo(); }
    clearInterval(ticker);
    if (playing) ticker = setInterval(render, 250);
    render();
  };

  const createPlayer = () => {
    new YT.Player(mount, {
      videoId,
      width: 200,
      height: 200,
      playerVars: { controls: 0, disablekb: 1, playsinline: 1, rel: 0 },
      events: {
        onReady: e => {
          player = e.target;
          if (wantPlay) player.playVideo();
        },
        onStateChange: onState,
        onError: () => { playing = false; started = false; wantPlay = false; render(); },
      },
    });
  };

  const load = () => {
    if (loading) return;
    loading = true;
    if (window.YT && YT.Player) return createPlayer();
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev && prev(); createPlayer(); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(s);
  };

  // Warm up as soon as the visitor heads toward the player, so the first click can start audio directly.
  ['pointerenter', 'focusin', 'touchstart'].forEach(e =>
    item.addEventListener(e, load, { once: true, passive: true }));

  toggles.forEach(btn => btn.addEventListener('click', () => {
    if (!player) { wantPlay = !wantPlay; load(); return; }
    if (playing) player.pauseVideo();
    else player.playVideo();
  }));
})();
