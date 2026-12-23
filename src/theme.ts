export const colors = {
  background: '#FAFAF7',
  surface: '#FFFFFF',
  // An opaque press tint rather than a translucent surface: a list row sits on
  // top of its own swipe action, so dimming it with opacity shows the trash
  // through on a plain tap.
  surfacePressed: '#F2F2EE',
  text: '#1A1A18',
  muted: '#777770',
  border: '#E5E5E0',
  error: '#A3261D',
  errorBackground: '#FBEAE8',
  // Terra cotta: destructive actions read as red without the alarm of a pure
  // signal red, and the warmth belongs next to the cookbook palette.
  danger: '#B85539',
  dangerText: '#FFFFFF',
  // Ink blue: the one colour in the palette whose job is to say "tap me". The
  // warm hues are all spoken for — terra cotta means destructive — and a link
  // that borrowed one would read as a warning rather than an address.
  link: '#3C5A73',
}

export const fonts = {
  serif: 'Georgia',
  mono: 'Menlo',
}
