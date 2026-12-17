import { Hono } from "hono"
import { consumeSsoToken, createSessionSetCookie, ssoReturnPath } from "@shopg41/auth"
import { auth } from "../auth/index.js"

const sso = new Hono()

// Single sign-on hand-off from shopG41: exchanges a one-time token for a real
// session cookie on this domain, then lands the user in the app.
sso.get("/sso/consume", async (c) => {
  const next = ssoReturnPath(c.req.query("next"))
  const userId = await consumeSsoToken(c.req.query("token") ?? "", "pigeon")
  if (!userId) return c.redirect(`${next}?sso=expired`, 302)
  try {
    const setCookie = await createSessionSetCookie(auth as never, userId)
    c.header("Set-Cookie", setCookie)
  } catch (error) {
    console.error("[sso] session creation failed:", error)
    return c.redirect(`${next}?sso=expired`, 302)
  }
  return c.redirect(next, 302)
})

export default sso
