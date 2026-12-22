export function identity(req: Request) {
  // The preview server doesn't inject the private site identity.
  return (
    req.headers.get("oai-authenticated-user-id") ||
    (process.env.NODE_ENV === "development" ? "preview" : null)
  )
}
export function writeAllowed(req: Request) {
  return (
    req.headers.get("x-grove") === "1" &&
    !["cross-site", "same-site"].includes(req.headers.get("sec-fetch-site") || "")
  )
}
export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } })
}
