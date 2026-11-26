export const roles = ["admin", "logist", "financier"] as const;
export function authConfig(env: NodeJS.ProcessEnv = process.env) {
  const production = env.NODE_ENV === "production";
  const origin =
    env.APP_ORIGIN ||
    (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : "");
  if (
    production &&
    (!origin ||
      new URL(origin).protocol !== "https:" ||
      new URL(origin).origin !== origin)
  )
    throw new Error(
      "Production requires APP_ORIGIN with an HTTPS origin and no trailing slash.",
    );
  const passwords = Object.fromEntries(
    roles.map((role) => {
      const password = production
        ? env[`${role.toUpperCase()}_PASSWORD`]
        : role;
      if (
        !password ||
        (production && (password.length < 16 || password === role))
      )
        throw new Error(
          `Set a strong ${role.toUpperCase()}_PASSWORD (at least 16 characters).`,
        );
      return [role, password];
    }),
  ) as Record<(typeof roles)[number], string>;
  return { production, origin, passwords };
}
