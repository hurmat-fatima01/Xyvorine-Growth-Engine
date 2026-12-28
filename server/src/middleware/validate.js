export function validateBody(schema) {
  return (req, res, next) => {
    req.body = schema.parse(req.body ?? {})
    next()
  }
}

// Express 5 exposes req.query and req.params as read-only getters, so parsed values live on req.valid.
export function validateQuery(schema) {
  return (req, res, next) => {
    req.valid = { ...req.valid, query: schema.parse(req.query) }
    next()
  }
}

export function validateParams(schema) {
  return (req, res, next) => {
    req.valid = { ...req.valid, params: schema.parse(req.params) }
    next()
  }
}
