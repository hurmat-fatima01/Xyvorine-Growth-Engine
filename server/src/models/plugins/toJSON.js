export function toJSONPlugin(schema, { hide = [] } = {}) {
  schema.set('toJSON', {
    virtuals: true,
    versionKey: false,
    transform(doc, ret) {
      ret.id = ret._id?.toString()
      delete ret._id
      for (const field of hide) delete ret[field]
      return ret
    },
  })
}
