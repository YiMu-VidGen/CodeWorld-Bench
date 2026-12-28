// Only show scores explicitly matched to the submitted guide and the original film.
window.paperFilmScore = function (tag) {
  const entry = window.CW_FILM_TASK?.[tag];
  if (!entry) return null;
  const [value, lo, hi] = entry;
  return value.toFixed(2) + (lo === hi ? '' : ' [' + lo.toFixed(2) + '–' + hi.toFixed(2) + ']');
};
