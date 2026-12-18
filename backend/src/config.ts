// Settings come from the environment. The service refuses to start if the security
// settings are missing, so it can never run unauthenticated by accident.
//
//   CALENDAR_SIGNING_KEY  key printed by:  rails runner 'puts Calendar::SessionTokenService.signing_key'
//   CHATWOOT_ORIGIN       origin of Chatwoot as seen in the browser, e.g. https://chat.example.com
//   CHATWOOT_ISSUER       value of FRONTEND_URL in Chatwoot (the token "iss")
//   DATABASE_URL          postgres://scaledesk_app:<password>@<host>:5432/scaledesk (URL-encode special characters)
//   CHATWOOT_INTERNAL_URL optional: where this server reaches Chatwoot, e.g. http://localhost:3000
//   CHATWOOT_API_TOKEN    optional: access token of a Chatwoot user, used only server side to read ticket subjects
//   PORT                  default 4001
export class AppConfig {
  constructor(
    readonly signingKey: string,
    readonly chatwootOrigin: string,
    readonly chatwootIssuer: string,
    readonly databaseUrl: string,
    readonly port: number,
    readonly chatwootInternalUrl: string = '',
    readonly chatwootApiToken: string = '',
  ) {}
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const { CALENDAR_SIGNING_KEY, CHATWOOT_ORIGIN, CHATWOOT_ISSUER, DATABASE_URL, PORT, CHATWOOT_INTERNAL_URL, CHATWOOT_API_TOKEN } = env;
  const missing = Object.entries({ CALENDAR_SIGNING_KEY, CHATWOOT_ORIGIN, CHATWOOT_ISSUER, DATABASE_URL })
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (missing.length) throw new Error(`Missing environment variables: ${missing.join(', ')}`);

  const internalUrl = (CHATWOOT_INTERNAL_URL ?? '').trim().replace(/\/+$/, '');
  if (internalUrl && !/^https?:\/\/[^\s/]+/.test(internalUrl)) throw new Error('CHATWOOT_INTERNAL_URL must be an http(s) URL');

  return new AppConfig(
    CALENDAR_SIGNING_KEY!,
    CHATWOOT_ORIGIN!,
    CHATWOOT_ISSUER!,
    DATABASE_URL!,
    Number(PORT) || 4001,
    internalUrl,
    (CHATWOOT_API_TOKEN ?? '').trim(),
  );
}
