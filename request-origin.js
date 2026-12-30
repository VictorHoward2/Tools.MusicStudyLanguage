export function publicOriginForRequest(req, publicOrigin, legacyOrigin) {
  if (legacyOrigin && req.hostname === new URL(legacyOrigin).hostname) return legacyOrigin
  return publicOrigin || `http://${req.get('host')}`
}
