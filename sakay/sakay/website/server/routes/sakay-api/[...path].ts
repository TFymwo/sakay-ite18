export default defineEventHandler(event => {
  const path = getRouterParam(event, 'path') || ''
  if (!/^[a-zA-Z0-9/-]+$/.test(path)) throw createError({ statusCode: 400 })
  const base = process.env.SAKAY_API_URL || 'http://127.0.0.1:4000/api'
  return proxyRequest(event, base.replace(/\/$/, '') + '/' + path + getRequestURL(event).search)
})
