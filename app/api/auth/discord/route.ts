import {
  randomBytes,
} from "crypto";

import {
  NextResponse,
  NextRequest,
} from "next/server";

import {
  getDiscordConfig,
} from "../../../lib/discord";

import {
  OAUTH_STATE_COOKIE_NAME,
  isSecureCookie,
} from "../../../lib/auth";

export async function GET(request: NextRequest) {
  const {
    clientId,
    redirectUri,
  } = getDiscordConfig();

  const state =
    randomBytes(32).toString(
      "hex",
    );

  const url =
    new URL(
      "https://discord.com/oauth2/authorize",
    );

  url.searchParams.set(
    "client_id",
    clientId,
  );

  url.searchParams.set(
    "response_type",
    "code",
  );

  url.searchParams.set(
    "redirect_uri",
    redirectUri,
  );

  url.searchParams.set(
    "scope",
    "identify",
  );

  url.searchParams.set(
    "state",
    state,
  );

  const response =
    NextResponse.redirect(url);

  response.cookies.set(
    OAUTH_STATE_COOKIE_NAME,
    state,
    {
      httpOnly: true,
      secure:
        isSecureCookie(),
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 10,
    },
  );

  const next = request.nextUrl.searchParams.get('next') ?? '';
  response.cookies.set('naegun_login_return', (next==='/halloween'||/^\/team-draft\/[RT][A-Z0-9]+$/.test(next)) ? next : '/', {
    httpOnly:true, secure:isSecureCookie(), sameSite:'lax', path:'/', maxAge:600,
  });
  return response;
}