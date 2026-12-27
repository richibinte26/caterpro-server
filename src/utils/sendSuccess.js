export function sendSuccess(res, { status = 200, data = null, meta } = {}) {
  res.status(status).json({ success: true, data, ...(meta && { meta }) });
}