// Health probe for the deployed SlipTrace app: the browser calls
// GET /api/health to learn whether a server-side wallet lookup exists.
// (scripts/server.mjs answers the same probe for local runs.)
export default function handler(req, res) {
  res.status(200).json({ ok: true, server: "sliptrace" });
}
