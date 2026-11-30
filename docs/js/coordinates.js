export function validPosition(ra, dec) {
  return Number.isFinite(ra) && ra >= 0 && ra < 360 && Number.isFinite(dec) && Math.abs(dec) <= 90;
}

export function angularDistance(ra1, dec1, ra2, dec2) {
  const radians = Math.PI / 180;
  const a = dec1 * radians,
    b = dec2 * radians;
  const cosine =
    Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos((ra1 - ra2) * radians);
  return Math.acos(Math.max(-1, Math.min(1, cosine))) / radians;
}

export function formatFov(degrees) {
  if (degrees >= 1) return `${degrees.toFixed(degrees >= 10 ? 0 : 1)}°`;
  if (degrees * 60 >= 1) return `${(degrees * 60).toFixed(1)}′`;
  return `${(degrees * 3600).toFixed(1)}″`;
}

export function parseCoordinateSearch(value) {
  const match = value.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*[,，\s]\s*([+-]?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const [ra, dec] = match.slice(1).map(Number);
  return validPosition(ra, dec) ? [ra, dec] : null;
}
