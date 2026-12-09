export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.name = 'HttpError'
    this.status = status
  }
}

/** Convert typed application and JSON-parser errors into a consistent public API response. */
export function errorHandler(error, _req, res, next) {
  if (res.headersSent) return next(error)
  const status =
    error instanceof HttpError
      ? error.status
      : error?.type === 'entity.too.large'
        ? 413
        : error?.type === 'entity.parse.failed'
          ? 400
          : 500

  if (status >= 500) console.error(error)
  const message =
    status === 413
      ? 'Request body is too large.'
      : status === 400 && error?.type === 'entity.parse.failed'
        ? 'Request body must be valid JSON.'
        : error instanceof HttpError
          ? error.message
          : 'Something went wrong.'
  res.status(status).json({ error: message })
}
